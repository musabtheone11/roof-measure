import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { constants, openSync, closeSync, readFileSync, writeFileSync, lstatSync, mkdirSync, chmodSync, existsSync, fsyncSync } from 'node:fs';
import { resolve, join, parse } from 'node:path';
import {POLICY as ALLOWANCE_CALCULATION_POLICY,validateAllowanceCalculationReservation,calculateDocumentedAllowance} from './allowance-calculation.mjs';
import {WALLET_POLICY} from './wallet-evidence.mjs';

const HASH = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/;
const MODES = new Set(['running', 'paused', 'stopped']);
const TERMINAL = new Set(['complete', 'needs-human', 'failed', 'cancelled', 'rejected']);
const MAX_ARTIFACT = 16 * 1024 * 1024;
const fail = (code, message) => { const e = new Error(message); e.code = code; throw e; };
const id = value => { if (typeof value !== 'string' || !ID.test(value)) fail('INVALID_ID', 'Invalid bounded identifier'); return value; };
const finite = (n, name) => { if (!Number.isFinite(n) || n < 0) fail('INVALID_LIMIT', `${name} must be finite and nonnegative`); return n; };
const json = value => { const s = JSON.stringify(value); if (typeof s !== 'string' || Buffer.byteLength(s) > 1024 * 1024) fail('INVALID_DATA', 'JSON data exceeds the storage bound'); return s; };
const stageLimit = row => { const task=JSON.parse(row.body); return Math.min(2, task.maxAttempts ?? 2, task.constraints?.maxAttempts ?? 2); };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const ALLOWANCE_LIMITS = Object.freeze({workflowUnits:500000000,dayUnits:1000000000,weekUnits:1000000000});
const units = (value,name) => { if(!Number.isSafeInteger(value)||value<0)fail('INVALID_ALLOWANCE',`${name} must be a nonnegative safe integer`);return value; };
const allowanceSnapshot = (value,now) => {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['reservedUnits','remainingUnits','observedAt','expiresAt','periodKey','unlimited'].includes(key)))fail('INVALID_ALLOWANCE','A bounded host-observed allowance snapshot is required');
  units(value.reservedUnits,'reservedUnits');
  if(value.reservedUnits===0)fail('INVALID_ALLOWANCE','Every free request requires a positive conservative allowance reservation');
  if(typeof value.unlimited!=='boolean')fail('INVALID_ALLOWANCE','unlimited must be an explicit boolean');
  if(!value.unlimited||value.remainingUnits!=null)units(value.remainingUnits,'remainingUnits');
  if(!Number.isSafeInteger(value.observedAt)||value.observedAt<0||value.observedAt>now||now-value.observedAt>60000||
    !Number.isSafeInteger(value.expiresAt)||value.expiresAt<=now||value.expiresAt<=value.observedAt)fail('ALLOWANCE_SNAPSHOT_STALE','Allowance observation must be at most60seconds old and unexpired');
  id(value.periodKey);return value;
};
const microUsd = usd => Math.round(usd * 1e6);
const walletReading = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.keyRef !== 'string' || !/^[a-f0-9]{16}$/.test(value.keyRef) ||
    ['keySpent', 'keyReserved', 'balance', 'reserved', 'readAt'].some(key => !Number.isSafeInteger(value[key]) || value[key] < 0))
    fail('INVALID_WALLET_READING', 'A wallet reading is a hashed key reference with nonnegative whole micro-dollar figures and a read time');
  return { keyRef: value.keyRef, keySpent: value.keySpent, keyReserved: value.keyReserved, balance: value.balance, reserved: value.reserved, readAt: value.readAt };
};

function noSymlinkPath(path) {
  const absolute = resolve(path), root = parse(absolute).root;
  let current = root;
  for (const part of absolute.slice(root.length).split(/[\\/]/).filter(Boolean)) {
    current = join(current, part);
    try { if (lstatSync(current).isSymbolicLink()) fail('UNSAFE_PATH', 'Symbolic links are not permitted in storage paths'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return absolute;
}

/** Single-host, durable organization state. This is NOT encrypted SQLite. */
export class OrgStore {
  constructor(directory, { now = Date.now } = {}) {
    if (typeof directory !== 'string' || !directory) fail('UNSAFE_PATH', 'A storage directory is required');
    this.directory = noSymlinkPath(directory);
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    chmodSync(this.directory, 0o700);
    this.blobDirectory = join(this.directory, 'artifacts');
    noSymlinkPath(this.blobDirectory);
    mkdirSync(this.blobDirectory, { mode: 0o700, recursive: true });
    chmodSync(this.blobDirectory, 0o700);
    this.now = now;
    const path = noSymlinkPath(join(this.directory, 'organization.sqlite'));
    if (!existsSync(path)) { const fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600); closeSync(fd); }
    if (!lstatSync(path).isFile()) fail('UNSAFE_PATH', 'Database must be a regular file');
    chmodSync(path, 0o600);
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
    const version = this.db.prepare('PRAGMA user_version').get().user_version;
    if (version !== 0 && version !== 1) { this.db.close(); fail('SCHEMA_VERSION', 'Unsupported organization schema version; back up before migration'); }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL, body TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
        fence INTEGER NOT NULL DEFAULT 0, worker TEXT, lease_until INTEGER,
        result TEXT, error TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS attempts (
        id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id),
        workflow_id TEXT NOT NULL, worker TEXT NOT NULL, fence INTEGER NOT NULL,
        state TEXT NOT NULL, reserve_usd REAL NOT NULL, charged_usd REAL NOT NULL,
        reported_usd REAL, created INTEGER NOT NULL, updated INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS attempts_workflow ON attempts(workflow_id,created);
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT, kind TEXT NOT NULL,
        detail TEXT NOT NULL, created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS attempt_allowances (
        attempt_id TEXT PRIMARY KEY REFERENCES attempts(id), task_id TEXT NOT NULL REFERENCES tasks(id),
        workflow_id TEXT NOT NULL, state TEXT NOT NULL,
        reserved_units INTEGER NOT NULL, charged_units INTEGER NOT NULL,
        reported_units INTEGER, estimated_units INTEGER,
        remaining_units INTEGER, observed_at INTEGER, expires_at INTEGER,
        period_key TEXT NOT NULL, unlimited INTEGER NOT NULL DEFAULT 0,
        model TEXT, evidence TEXT, legacy INTEGER NOT NULL DEFAULT 0,
        created INTEGER NOT NULL, updated INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS allowance_workflow ON attempt_allowances(workflow_id,created);
      CREATE TABLE IF NOT EXISTS allowance_calculation_authorizations (
        attempt_id TEXT PRIMARY KEY REFERENCES attempts(id),
        policy TEXT NOT NULL, model TEXT NOT NULL, weight INTEGER NOT NULL,
        quote_artifact_hash TEXT NOT NULL, created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS allowance_calculation_dispatches (
        attempt_id TEXT PRIMARY KEY REFERENCES allowance_calculation_authorizations(attempt_id),
        quote_artifact_hash TEXT NOT NULL, dispatched_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS allowance_calculations (
        attempt_id TEXT PRIMARY KEY REFERENCES allowance_calculation_authorizations(attempt_id),
        task_id TEXT NOT NULL REFERENCES tasks(id), policy TEXT NOT NULL,
        model TEXT NOT NULL, weight INTEGER NOT NULL,
        quote_artifact_hash TEXT NOT NULL, response_artifact_hash TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL, completion_tokens INTEGER NOT NULL,
        calculated_units INTEGER NOT NULL, proof_artifact_hash TEXT NOT NULL,
        created INTEGER NOT NULL
      );
      INSERT OR IGNORE INTO settings(key,value) VALUES ('control','paused');
      INSERT OR IGNORE INTO settings(key,value) VALUES ('budgetIncident','false');
      INSERT OR IGNORE INTO settings(key,value) VALUES ('allowanceIncident','false');
      PRAGMA user_version=1;
    `);
    if (!this.db.prepare('PRAGMA table_info(tasks)').all().some(column => column.name === 'not_before')) this.db.exec('ALTER TABLE tasks ADD COLUMN not_before INTEGER NOT NULL DEFAULT 0');
  }

  close() { this.db.close(); }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  event(taskId, kind, detail = {}) {
    this.db.prepare('INSERT INTO events(task_id,kind,detail,created) VALUES (?,?,?,?)').run(taskId, kind, json(detail), this.now());
  }
  events(taskId) {
    const rows = taskId ? this.db.prepare('SELECT * FROM events WHERE task_id=? ORDER BY seq').all(id(taskId)) : this.db.prepare('SELECT * FROM events ORDER BY seq').all();
    return rows.map(row => ({ ...row, detail: JSON.parse(row.detail) }));
  }
  putArtifact(value) {
    if (!(value instanceof Uint8Array) && typeof value !== 'string') fail('INVALID_DATA', 'Artifact must be bytes or text');
    const bytes = Buffer.from(value);
    if (bytes.length > MAX_ARTIFACT) fail('ARTIFACT_LIMIT', 'Artifact exceeds 16 MiB');
    const hash = digest(bytes), path = noSymlinkPath(join(this.blobDirectory, hash));
    try {
      const fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW || 0), 0o600);
      try { writeFileSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (digest(this.readArtifact(hash)) !== hash) fail('ARTIFACT_CORRUPT', 'Existing artifact hash is invalid');
    }
    return { hash, bytes: bytes.length };
  }
  readArtifact(hash) {
    if (typeof hash !== 'string' || !HASH.test(hash)) fail('INVALID_HASH', 'Invalid artifact hash');
    const path = noSymlinkPath(join(this.blobDirectory, hash)), stat = lstatSync(path);
    if (!stat.isFile() || stat.size > MAX_ARTIFACT) fail('UNSAFE_PATH', 'Artifact must be a bounded regular file');
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    let bytes;
    try { bytes = readFileSync(fd); } finally { closeSync(fd); }
    if (bytes.length > MAX_ARTIFACT || digest(bytes) !== hash) fail('ARTIFACT_CORRUPT', 'Artifact content does not match its hash');
    return bytes;
  }
  enqueue(task) {
    if (!task || typeof task !== 'object' || Array.isArray(task)) fail('INVALID_TASK', 'Task must be an object');
    const taskId = id(task.id), workflowId = id(task.workflowId ?? taskId), body = json(task), now = this.now();
    return this.transaction(() => {
      const old = this.db.prepare('SELECT body FROM tasks WHERE id=?').get(taskId);
      if (old) { if (old.body !== body) fail('TASK_CONFLICT', 'Task identifier already binds different inputs'); return this.getTask(taskId); }
      this.db.prepare('INSERT INTO tasks(id,workflow_id,body,created,updated) VALUES (?,?,?,?,?)').run(taskId, workflowId, body, now, now);
      this.event(taskId, 'queued');
      return this.getTask(taskId);
    });
  }
  decode(row) {
    if (!row) return null;
    return { ...JSON.parse(row.body), status: row.status, attempts: row.attempts, fence: row.fence, workerId: row.worker,
      leaseUntil: row.lease_until, result: row.result ? JSON.parse(row.result) : null, error: row.error,
      createdAt: row.created, updatedAt: row.updated, notBefore: row.not_before };
  }
  getTask(taskId) { return this.decode(this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id(taskId))); }
  listTasks() { return this.db.prepare('SELECT * FROM tasks ORDER BY created,id').all().map(row => this.decode(row)); }
  getControl() { return this.db.prepare("SELECT value FROM settings WHERE key='control'").get().value; }
  setControl(mode) {
    if (!MODES.has(mode)) fail('INVALID_CONTROL', 'Control must be running, paused, or stopped');
    return this.transaction(() => { this.db.prepare("UPDATE settings SET value=? WHERE key='control'").run(mode); this.event(null, 'control', { mode }); return mode; });
  }
  requireLease(taskId, workerId, fence) {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id(taskId));
    if (!row || row.status !== 'leased' || row.worker !== id(workerId) || row.fence !== fence || row.lease_until <= this.now()) fail('STALE_LEASE', 'Lease is expired or belongs to another worker/fence');
    return row;
  }
  releaseUndispatchedAllowance(taskId,fence=null) {
    const clause=fence===null?'':' AND fence=?',parameters=fence===null?[taskId]:[taskId,fence];
    this.db.prepare(`UPDATE attempt_allowances SET state='cancelled',charged_units=0,updated=? WHERE state='reserved' AND attempt_id IN (SELECT id FROM attempts WHERE task_id=?${clause} AND state='reserved')`).run(this.now(),...parameters);
    this.db.prepare(`UPDATE attempt_allowances SET state='unknown',updated=? WHERE state='dispatched' AND attempt_id IN (SELECT id FROM attempts WHERE task_id=?${clause} AND state='dispatched')`).run(this.now(),...parameters);
  }
  checkAllowance(row,snapshot,additionalUnits=snapshot.reservedUnits) {
    const held="state IN ('reserved','dispatched','unknown')";
    const flow=this.db.prepare('SELECT coalesce(sum(charged_units),0) AS n FROM attempt_allowances WHERE workflow_id=?').get(row.workflow_id).n;
    const day=this.db.prepare('SELECT coalesce(sum(charged_units),0) AS n FROM attempt_allowances WHERE created>=?').get(this.now()-86400000).n;
    const week=this.db.prepare('SELECT coalesce(sum(charged_units),0) AS n FROM attempt_allowances WHERE created>=?').get(this.now()-7*86400000).n;
    if(flow+additionalUnits>ALLOWANCE_LIMITS.workflowUnits||day+additionalUnits>ALLOWANCE_LIMITS.dayUnits||week+additionalUnits>ALLOWANCE_LIMITS.weekUnits)fail('ALLOWANCE_LIMIT','A fixed workflow, rolling-day or rolling-seven-day allowance ceiling prevents dispatch');
    // Exact usage settled before this snapshot is already reflected by the
    // provider. Later settlements must still be counted when reusing a snapshot.
    const outstanding=this.db.prepare(`SELECT coalesce(sum(charged_units),0) AS n FROM attempt_allowances WHERE ${held} OR (state='settled' AND updated>=?)`).get(snapshot.observedAt).n;
    if(!snapshot.unlimited&&outstanding+additionalUnits>snapshot.remainingUnits)fail('ALLOWANCE_EXHAUSTED','Fresh provider remaining allowance cannot cover unresolved holds and new work');
  }
  calculationArtifact(hash) {
    if(typeof hash!=='string'||!HASH.test(hash))fail('INVALID_CALCULATION_ARTIFACT','A content-addressed calculation artifact is required');
    try{return JSON.parse(this.readArtifact(hash).toString('utf8'));}
    catch{fail('INVALID_CALCULATION_ARTIFACT','Calculation evidence is missing, corrupt or not JSON');}
  }
  calculationAuthorization(spec,snapshot,row,usd) {
    if(spec===null)return null;
    if(!snapshot||usd!==0)fail('ALLOWANCE_CALCULATION_REQUIRES_FREE_RESERVATION','Documented allowance calculation requires a zero-dollar allowance reservation');
    let checked;
    try {
      if(!spec||typeof spec!=='object'||Array.isArray(spec)||Object.keys(spec).some(k=>!['policy','model','weight','quoteArtifactHash'].includes(k)))
        return {eligible:false,reason:'INVALID_CALCULATION_AUTHORIZATION'};
      const quoteArtifact=this.calculationArtifact(spec.quoteArtifactHash);
      checked=validateAllowanceCalculationReservation({authorization:spec,quoteArtifact,at:this.now()});
    }catch(error){return {eligible:false,reason:error.code||'INVALID_CALCULATION_QUOTE'};}
    if(checked?.blockDispatch)fail('ALLOWANCE_CALCULATION_DISPATCH_BLOCKED','Current quote contradicts the authorized free model or published bounds');
    if(checked?.eligible!==true)return {eligible:false,reason:checked?.reason||'UNVERIFIED_CALCULATION_QUOTE'};
    const maxOutput=JSON.parse(row.body).constraints?.maxOutputTokens??2000;
    const context=checked.publishedContextTokens,weight=checked.publishedWeight;
    const minimum=(context+Math.max(context,maxOutput))*weight;
    if(!Number.isSafeInteger(context)||context<1||!Number.isSafeInteger(weight)||weight<1||!Number.isSafeInteger(minimum)||minimum<1||snapshot.reservedUnits<minimum)
      fail('ALLOWANCE_CALCULATION_RESERVATION_INSUFFICIENT','The complete published conservative weighted window must remain reserved');
    return {eligible:true,authorization:{policy:spec.policy,model:spec.model,weight:spec.weight,quoteArtifactHash:spec.quoteArtifactHash}};
  }
  claim(workerId, { leaseMs = 120000 } = {}) {
    id(workerId); if (!Number.isInteger(leaseMs) || leaseMs < 1 || leaseMs > 120000) fail('INVALID_LIMIT', 'Lease must be 1–120000 ms');
    return this.transaction(() => {
      if (this.getControl() !== 'running') return null;
      // Admission is serialized across processes, not merely within one worker.
      // Expired leases must be reconciled by recover() before another claim.
      if (this.db.prepare("SELECT count(*) AS n FROM tasks WHERE status='leased'").get().n >= 1) return null;
      const row = this.db.prepare("SELECT * FROM tasks WHERE status='pending' AND attempts<2 AND not_before<=? ORDER BY created,id").all(this.now()).find(candidate => {
        if (candidate.attempts >= stageLimit(candidate)) return false;
        const previous = JSON.parse(candidate.body).constraints?.previousTaskId;
        if (previous == null) return true;
        return this.db.prepare('SELECT status FROM tasks WHERE id=?').get(String(previous))?.status === 'complete';
      });
      if (!row) return null;
      const until = this.now() + leaseMs;
      this.db.prepare("UPDATE tasks SET status='leased',attempts=attempts+1,fence=fence+1,worker=?,lease_until=?,updated=? WHERE id=?").run(workerId, until, this.now(), row.id);
      this.event(row.id, 'leased', { workerId, fence: row.fence + 1 });
      return this.getTask(row.id);
    });
  }
  heartbeat(taskId, workerId, fence, leaseMs = 120000) {
    if (!Number.isInteger(leaseMs) || leaseMs < 1 || leaseMs > 120000) fail('INVALID_LIMIT', 'Invalid heartbeat lease');
    return this.transaction(() => { this.requireLease(taskId, workerId, fence); const until = this.now() + leaseMs; this.db.prepare('UPDATE tasks SET lease_until=?,updated=? WHERE id=?').run(until, this.now(), taskId); return until; });
  }
  finish(taskId, workerId, fence, { status, result = null, error = null, nextTask = null } = {}) {
    if (!TERMINAL.has(status)) fail('INVALID_STATUS', 'Finish requires an explicit terminal state');
    const resultText = result == null ? null : json(result), errorText = error == null ? null : String(error).slice(0, 4000);
    return this.transaction(() => {
      this.requireLease(taskId, workerId, fence);
      if (nextTask !== null) {
        if (status !== 'complete' || !nextTask || typeof nextTask !== 'object' || nextTask.constraints?.previousTaskId !== taskId) fail('INVALID_DEPENDENCY', 'Atomic handoff requires a completed parent and matching previousTaskId');
        const nextId = id(nextTask.id), nextWorkflow = id(nextTask.workflowId ?? nextId), body = json(nextTask);
        if (nextId === taskId) fail('INVALID_DEPENDENCY', 'A task cannot depend on itself');
        const old = this.db.prepare('SELECT body FROM tasks WHERE id=?').get(nextId);
        if (old && old.body !== body) fail('TASK_CONFLICT', 'Next task identifier already binds different inputs');
        if (!old) {
          this.db.prepare('INSERT INTO tasks(id,workflow_id,body,created,updated) VALUES (?,?,?,?,?)').run(nextId, nextWorkflow, body, this.now(), this.now());
          this.event(nextId, 'queued', { previousTaskId: taskId });
        }
      }
      this.db.prepare('UPDATE tasks SET status=?,result=?,error=?,worker=NULL,lease_until=NULL,updated=? WHERE id=?').run(status, resultText, errorText, this.now(), taskId);
      this.releaseUndispatchedAllowance(taskId,fence);
      this.db.prepare("UPDATE attempts SET state='unknown',updated=? WHERE task_id=? AND fence=? AND state='dispatched'").run(this.now(), taskId, fence);
      this.db.prepare("UPDATE attempts SET state='cancelled',charged_usd=0,updated=? WHERE task_id=? AND fence=? AND state='reserved'").run(this.now(), taskId, fence);
      this.event(taskId, 'finished', { status, fence });
      return this.getTask(taskId);
    });
  }
  cancel(taskId, { onlyUndispatchedPending = false } = {}) {
    return this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id(taskId));
      if (!row) fail('TASK_MISSING', 'Task does not exist');
      // Optional worker quarantine is a conditional mutation inside the same
      // write transaction as cancellation; another connection cannot claim or
      // dispatch between the eligibility check and the fence change.
      if (onlyUndispatchedPending && (row.status !== 'pending' ||
        this.db.prepare("SELECT count(*) AS n FROM attempts WHERE task_id=? AND state IN ('dispatched','unknown','settled')").get(taskId).n ||
        this.db.prepare("SELECT count(*) AS n FROM events WHERE task_id=? AND kind='dispatched'").get(taskId).n ||
        this.db.prepare("SELECT count(*) AS n FROM attempt_allowances WHERE task_id=? AND state IN ('dispatched','unknown','settled')").get(taskId).n)) return null;
      if (TERMINAL.has(row.status)) return this.getTask(taskId);
      this.db.prepare("UPDATE tasks SET status='cancelled',worker=NULL,lease_until=NULL,fence=fence+1,updated=? WHERE id=?").run(this.now(), taskId);
      this.releaseUndispatchedAllowance(taskId);
      this.db.prepare("UPDATE attempts SET state='unknown',updated=? WHERE task_id=? AND state='dispatched'").run(this.now(), taskId);
      this.db.prepare("UPDATE attempts SET state='cancelled',charged_usd=0,updated=? WHERE task_id=? AND state='reserved'").run(this.now(), taskId);
      this.event(taskId, 'cancelled'); return this.getTask(taskId);
    });
  }
  retry(taskId, workerId, fence, { notBefore = this.now(), error = null } = {}) {
    finite(notBefore, 'notBefore');
    return this.transaction(() => {
      const row = this.requireLease(taskId, workerId, fence);
      if (row.attempts >= stageLimit(row)) fail('ATTEMPT_LIMIT', 'Stage acquisition limit exhausted');
      const unknown = this.db.prepare("SELECT count(*) AS n FROM attempts WHERE task_id=? AND state IN ('dispatched','unknown')").get(taskId).n;
      if (unknown) fail('UNKNOWN_BILLING', 'Ambiguous dispatched requests cannot be retried automatically');
      if(this.db.prepare("SELECT count(*) AS n FROM attempt_allowances WHERE task_id=? AND state IN ('dispatched','unknown')").get(taskId).n)fail('UNKNOWN_ALLOWANCE','Ambiguous allowance usage cannot be retried automatically');
      this.releaseUndispatchedAllowance(taskId);
      this.db.prepare("UPDATE attempts SET state='cancelled',charged_usd=0,updated=? WHERE task_id=? AND state='reserved'").run(this.now(), taskId);
      this.db.prepare("UPDATE tasks SET status='pending',worker=NULL,lease_until=NULL,not_before=?,error=?,updated=? WHERE id=?").run(notBefore, error == null ? null : String(error).slice(0, 4000), this.now(), taskId);
      this.event(taskId, 'retry-scheduled', { notBefore, fence }); return this.getTask(taskId);
    });
  }
  retryFailed(taskId, { operatorId, evidence, notBefore = this.now() } = {}) {
    id(operatorId); finite(notBefore, 'notBefore');
    if (typeof evidence !== 'string' || !evidence.trim() || evidence.length > 4000) fail('REVIEW_REQUIRED', 'A bounded operator explanation is required');
    return this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id(taskId));
      if (!row || !['failed', 'needs-human'].includes(row.status)) fail('INVALID_STATUS', 'Only a failed or needs-human task can be explicitly retried');
      if (row.attempts >= stageLimit(row)) fail('ATTEMPT_LIMIT', 'Stage attempt limit remains binding after human review');
      if (this.db.prepare("SELECT count(*) AS n FROM attempts WHERE task_id=? AND state IN ('dispatched','unknown')").get(taskId).n) fail('UNKNOWN_BILLING', 'Ambiguous requests require separate billing reconciliation before retry');
      if(this.db.prepare("SELECT count(*) AS n FROM attempt_allowances WHERE task_id=? AND state IN ('dispatched','unknown')").get(taskId).n)fail('UNKNOWN_ALLOWANCE','Ambiguous allowance usage requires separate reconciliation before retry');
      this.db.prepare("UPDATE tasks SET status='pending',worker=NULL,lease_until=NULL,not_before=?,updated=? WHERE id=?").run(notBefore, this.now(), taskId);
      this.event(taskId, 'operator-retry', { operatorId, evidence, notBefore });
      return this.getTask(taskId);
    });
  }
  recover() {
    return this.transaction(() => {
      const rows = this.db.prepare("SELECT * FROM tasks WHERE status='leased' AND lease_until<=?").all(this.now());
      for (const row of rows) {
        const sent = this.db.prepare("SELECT count(*) AS n FROM attempts WHERE task_id=? AND fence=? AND state IN ('dispatched','unknown','settled')").get(row.id, row.fence).n;
        const status = sent || row.attempts >= stageLimit(row) ? 'needs-human' : 'pending';
        this.db.prepare('UPDATE tasks SET status=?,worker=NULL,lease_until=NULL,updated=?,error=? WHERE id=?').run(status, this.now(), sent ? 'Ambiguous dispatched attempt; reconcile without automatic resubmission' : row.attempts >= stageLimit(row) ? 'Stage attempt limit exhausted' : null, row.id);
        this.releaseUndispatchedAllowance(row.id);
        this.db.prepare("UPDATE attempts SET state='unknown',updated=? WHERE task_id=? AND state='dispatched'").run(this.now(), row.id);
        this.db.prepare("UPDATE attempts SET state='cancelled',charged_usd=0,updated=? WHERE task_id=? AND state='reserved'").run(this.now(), row.id);
        this.event(row.id, 'recovered', { status, fence: row.fence });
      }
      return rows.length;
    });
  }
  reserve(taskId, workerId, fence, { usd = 0, requestLimit = 0, maxUsd = 0, hourUsd = 0, dayUsd = 0, weekUsd = 0, monthUsd = 0, allowance = null, allowanceHeadroomUnits = 0, allowanceCalculationReservation = null } = {}) {
    for (const [name, value] of Object.entries({ usd, requestLimit, maxUsd, hourUsd, dayUsd, weekUsd, monthUsd })) finite(value, name);
    if (!Number.isInteger(requestLimit)) fail('INVALID_LIMIT', 'Request limit must be an integer');
    units(allowanceHeadroomUnits,'allowanceHeadroomUnits');
    if(allowanceHeadroomUnits>ALLOWANCE_LIMITS.workflowUnits||(allowance===null&&allowanceHeadroomUnits!==0))fail('INVALID_ALLOWANCE','Allowance headroom requires a bounded allowance reservation');
    return this.transaction(() => {
      const row = this.requireLease(taskId, workerId, fence);
      if (this.getControl() !== 'running') fail('PAUSED', 'Admission is paused or stopped');
      if (this.db.prepare("SELECT value FROM settings WHERE key='budgetIncident'").get().value === 'true') fail('BUDGET_INCIDENT', 'Usage exceeded a reservation; operator investigation required');
      if(this.db.prepare("SELECT value FROM settings WHERE key='allowanceIncident'").get().value==='true')fail('ALLOWANCE_INCIDENT','Allowance usage exceeded its reservation; operator investigation required');
      const snapshot=allowance===null?null:allowanceSnapshot(allowance,this.now());
      const calculation=this.calculationAuthorization(allowanceCalculationReservation,snapshot,row,usd);
      const workflow = this.db.prepare('SELECT count(*) AS requests,coalesce(sum(charged_usd),0) AS usd FROM attempts WHERE workflow_id=?').get(row.workflow_id);
      const stage = this.db.prepare('SELECT count(*) AS requests FROM attempts WHERE task_id=?').get(taskId);
      const hour = this.db.prepare('SELECT coalesce(sum(charged_usd),0) AS usd FROM attempts WHERE created>=?').get(this.now() - 3600000).usd;
      const day = this.db.prepare('SELECT coalesce(sum(charged_usd),0) AS usd FROM attempts WHERE created>=?').get(this.now() - 86400000).usd;
      const week = this.db.prepare('SELECT coalesce(sum(charged_usd),0) AS usd FROM attempts WHERE created>=?').get(this.now() - 7 * 86400000).usd;
      const date = new Date(this.now()), monthStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
      const month = this.db.prepare('SELECT coalesce(sum(charged_usd),0) AS usd FROM attempts WHERE created>=?').get(monthStart).usd;
      if (workflow.requests + 1 > requestLimit || stage.requests >= stageLimit(row) || workflow.usd + usd > maxUsd || hour + usd > hourUsd || day + usd > dayUsd || week + usd > weekUsd || month + usd > monthUsd) fail('BUDGET_LIMIT', 'A persisted workflow, stage, hourly, daily, rolling-seven-day, or UTC-calendar-month ceiling prevents dispatch');
      if(snapshot)this.checkAllowance(row,snapshot);
      if(snapshot&&allowanceHeadroomUnits>0) {
        try{this.checkAllowance(row,{...snapshot,reservedUnits:snapshot.reservedUnits+allowanceHeadroomUnits});}
        catch(error){if(['ALLOWANCE_LIMIT','ALLOWANCE_EXHAUSTED'].includes(error.code))fail('ALLOWANCE_DESIGN_CAPACITY_RESERVED','Allowance capacity is protected for the design phase');throw error;}
      }
      const attemptId = randomUUID();
      this.db.prepare("INSERT INTO attempts(id,task_id,workflow_id,worker,fence,state,reserve_usd,charged_usd,created,updated) VALUES (?,?,?,?,?,'reserved',?,?,?,?)").run(attemptId, taskId, row.workflow_id, workerId, fence, usd, usd, this.now(), this.now());
      if(snapshot){
        this.db.prepare("INSERT INTO attempt_allowances(attempt_id,task_id,workflow_id,state,reserved_units,charged_units,remaining_units,observed_at,expires_at,period_key,unlimited,created,updated) VALUES (?,?,?,'reserved',?,?,?,?,?,?,?,?,?)").run(attemptId,taskId,row.workflow_id,snapshot.reservedUnits,snapshot.reservedUnits,snapshot.remainingUnits??null,snapshot.observedAt,snapshot.expiresAt,snapshot.periodKey,snapshot.unlimited?1:0,this.now(),this.now());
        this.event(taskId,'allowance-reserved',{attemptId,reservedUnits:snapshot.reservedUnits,periodKey:snapshot.periodKey});
      }
      if(calculation?.eligible){
        const auth=calculation.authorization;
        this.db.prepare('INSERT INTO allowance_calculation_authorizations(attempt_id,policy,model,weight,quote_artifact_hash,created) VALUES (?,?,?,?,?,?)')
          .run(attemptId,auth.policy,auth.model,auth.weight,auth.quoteArtifactHash,this.now());
        this.event(taskId,'allowance-calculation-authorized',{attemptId,policy:auth.policy,model:auth.model,weight:auth.weight,quoteArtifactHash:auth.quoteArtifactHash});
      }else if(calculation){
        this.event(taskId,'allowance-calculation-authorization-rejected',{attemptId,reason:calculation.reason});
      }
      this.event(taskId, 'reserved', { attemptId, usd }); return attemptId;
    });
  }
  requireAttempt(attemptId, workerId, fence) {
    const attempt = this.db.prepare('SELECT * FROM attempts WHERE id=?').get(id(attemptId));
    if (!attempt || attempt.worker !== workerId || attempt.fence !== fence) fail('STALE_LEASE', 'Attempt does not belong to this worker/fence');
    this.requireLease(attempt.task_id, workerId, fence); return attempt;
  }
  dispatch(attemptId, workerId, fence, {beforeDispatch} = {}) {
    if(beforeDispatch!==undefined&&(typeof beforeDispatch!=='function'||beforeDispatch.constructor?.name==='AsyncFunction'))fail('INVALID_DISPATCH_HOOK','The trusted beforeDispatch hook must be synchronous');
    return this.transaction(() => {
      const attempt = this.requireAttempt(attemptId, workerId, fence);
      if (this.getControl() !== 'running') fail('PAUSED', 'Admission is paused or stopped');
      if (attempt.state !== 'reserved') fail('ATTEMPT_STATE', 'Only a reserved attempt can be dispatched once');
      if(this.db.prepare("SELECT value FROM settings WHERE key='allowanceIncident'").get().value==='true')fail('ALLOWANCE_INCIDENT','Allowance reservation breach requires reconciliation before dispatch');
      const storedAllowance=this.db.prepare('SELECT * FROM attempt_allowances WHERE attempt_id=?').get(attemptId);
      if(storedAllowance){
        const snapshot=allowanceSnapshot({reservedUnits:storedAllowance.reserved_units,remainingUnits:storedAllowance.remaining_units,
          observedAt:storedAllowance.observed_at,expiresAt:storedAllowance.expires_at,periodKey:storedAllowance.period_key,unlimited:storedAllowance.unlimited===1},this.now());
        this.checkAllowance(attempt,snapshot,0);
      }
      const calculation=this.db.prepare('SELECT * FROM allowance_calculation_authorizations WHERE attempt_id=?').get(attemptId);
      if(calculation){
        const authorization={policy:calculation.policy,model:calculation.model,weight:calculation.weight,quoteArtifactHash:calculation.quote_artifact_hash};
        let quote;
        try{quote=validateAllowanceCalculationReservation({authorization,quoteArtifact:this.calculationArtifact(calculation.quote_artifact_hash),at:this.now()});}
        catch(error){quote={eligible:false,reason:error.code||'INVALID_CALCULATION_QUOTE'};}
        if(quote?.blockDispatch)fail('ALLOWANCE_CALCULATION_DISPATCH_BLOCKED','Current quote contradicts the authorized free model or published bounds');
        if(quote?.eligible===true){
          this.db.prepare('INSERT INTO allowance_calculation_dispatches(attempt_id,quote_artifact_hash,dispatched_at) VALUES (?,?,?)')
            .run(attemptId,calculation.quote_artifact_hash,this.now());
          this.event(attempt.task_id,'allowance-calculation-dispatch-eligible',{attemptId,policy:calculation.policy,quoteArtifactHash:calculation.quote_artifact_hash});
        }else this.event(attempt.task_id,'allowance-calculation-dispatch-ineligible',{attemptId,reason:quote?.reason||'UNVERIFIED_CALCULATION_QUOTE'});
      }
      // Trusted host-only coordination. Its marker and dispatch commit together;
      // a failure rolls back both, before any external provider operation.
      if(beforeDispatch){
        const result=beforeDispatch({attemptId:attempt.id,taskId:attempt.task_id,workflowId:attempt.workflow_id});
        if(result&&typeof result.then==='function')fail('INVALID_DISPATCH_HOOK','The trusted beforeDispatch hook cannot return asynchronous work');
      }
      this.db.prepare("UPDATE attempts SET state='dispatched',updated=? WHERE id=?").run(this.now(), attemptId);
      this.db.prepare("UPDATE attempt_allowances SET state='dispatched',updated=? WHERE attempt_id=? AND state='reserved'").run(this.now(),attemptId);
      this.event(attempt.task_id, 'dispatched', { attemptId }); return attemptId;
    });
  }
  documentedAllowanceCalculation(attempt,allowance,spec,reportedAllowanceUnits,reportedUsd) {
    const reject=reason=>({eligible:false,reason});
    if(!spec||typeof spec!=='object'||Array.isArray(spec)||Object.keys(spec).some(k=>!['policy','quoteArtifactHash','responseArtifactHash'].includes(k))||
      spec.policy!==ALLOWANCE_CALCULATION_POLICY||!HASH.test(spec.quoteArtifactHash||'')||!HASH.test(spec.responseArtifactHash||''))return reject('INVALID_CALCULATION_SETTLEMENT');
    if(!allowance||attempt.reserve_usd!==0)return reject('FREE_ALLOWANCE_RESERVATION_REQUIRED');
    if(reportedUsd!==null&&reportedUsd!==0)return reject('CONFLICTING_WALLET_USAGE');
    if(reportedAllowanceUnits!==null)return reject('CONFLICTING_ALLOWANCE_SETTLEMENT');
    const auth=this.db.prepare('SELECT * FROM allowance_calculation_authorizations WHERE attempt_id=?').get(attempt.id);
    if(!auth)return reject('PROSPECTIVE_AUTHORIZATION_MISSING');
    if(auth.policy!==spec.policy||auth.quote_artifact_hash!==spec.quoteArtifactHash)return reject('RESERVATION_QUOTE_BINDING_MISMATCH');
    const dispatched=this.db.prepare('SELECT * FROM allowance_calculation_dispatches WHERE attempt_id=?').get(attempt.id);
    if(!dispatched||dispatched.quote_artifact_hash!==auth.quote_artifact_hash)return reject('ELIGIBLE_DISPATCH_PROOF_MISSING');
    const authorization={policy:auth.policy,model:auth.model,weight:auth.weight,quoteArtifactHash:auth.quote_artifact_hash};
    let checked;
    try {
      checked=calculateDocumentedAllowance({authorization,quoteArtifact:this.calculationArtifact(spec.quoteArtifactHash),
        responseArtifact:this.calculationArtifact(spec.responseArtifactHash),dispatchAt:dispatched.dispatched_at,attemptId:attempt.id,taskId:attempt.task_id});
    }catch(error){return reject(error.code||'INVALID_CALCULATION_ARTIFACT');}
    if(checked?.eligible!==true)return reject(checked?.reason||'CALCULATION_UNVERIFIED');
    const p=checked.proof?.promptTokens,c=checked.proof?.completionTokens,weight=auth.weight,total=p+c;
    const calculated=Math.ceil(total*weight);
    if(!Number.isSafeInteger(p)||p<0||!Number.isSafeInteger(c)||c<0||!Number.isSafeInteger(total)||
      !Number.isSafeInteger(weight)||weight<1||checked.proof?.weight!==weight||!Number.isSafeInteger(calculated)||calculated<0||checked.units!==calculated)
      return reject('CALCULATION_RECOMPUTATION_FAILED');
    return {eligible:true,units:calculated,authorization,dispatchAt:dispatched.dispatched_at,
      proof:{schemaVersion:1,kind:'documented-calculated-allowance-v1',directlyReported:false,
        ...checked.proof,attemptBinding:{attemptId:attempt.id,taskId:attempt.task_id,model:auth.model,protocol:'chat/completions'},
        quoteArtifactHash:spec.quoteArtifactHash,responseArtifactHash:spec.responseArtifactHash,
        dispatchAt:dispatched.dispatched_at,calculatedUnits:calculated}};
  }
  settle(attemptId, workerId, fence, { reportedUsd = null, reportedAllowanceUnits = null, estimatedAllowanceUnits = null, allowanceCalculation = null } = {}) {
    if (reportedUsd !== null) finite(reportedUsd, 'reportedUsd');
    if(reportedAllowanceUnits!==null)units(reportedAllowanceUnits,'reportedAllowanceUnits');
    if(estimatedAllowanceUnits!==null)units(estimatedAllowanceUnits,'estimatedAllowanceUnits');
    return this.transaction(() => {
      const attempt = this.requireAttempt(attemptId, workerId, fence);
      if (attempt.state !== 'dispatched') fail('ATTEMPT_STATE', 'Only a dispatched attempt can be settled once');
      const allowance=this.db.prepare('SELECT * FROM attempt_allowances WHERE attempt_id=?').get(attemptId);
      const calculation=allowanceCalculation===null?null:this.documentedAllowanceCalculation(attempt,allowance,allowanceCalculation,reportedAllowanceUnits,reportedUsd);
      const state = reportedUsd === null ? 'unknown' : 'settled', charged = reportedUsd ?? attempt.reserve_usd;
      this.db.prepare('UPDATE attempts SET state=?,reported_usd=?,charged_usd=?,updated=? WHERE id=?').run(state, reportedUsd, charged, this.now(), attemptId);
      if (reportedUsd !== null && reportedUsd > attempt.reserve_usd) this.db.prepare("UPDATE settings SET value='true' WHERE key='budgetIncident'").run();
      if(allowance){
        const directReported=calculation===null?reportedAllowanceUnits:null;
        const calculated=calculation?.eligible===true?calculation.units:null;
        const allowanceState=calculated!==null||directReported!==null?'settled':'unknown',chargedUnits=calculated??directReported??allowance.reserved_units;
        if(calculated!==null){
          const proofArtifact=this.putArtifact(Buffer.from(JSON.stringify(calculation.proof)));
          this.db.prepare('INSERT INTO allowance_calculations(attempt_id,task_id,policy,model,weight,quote_artifact_hash,response_artifact_hash,prompt_tokens,completion_tokens,calculated_units,proof_artifact_hash,created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(attemptId,attempt.task_id,calculation.authorization.policy,calculation.authorization.model,calculation.authorization.weight,
              allowanceCalculation.quoteArtifactHash,allowanceCalculation.responseArtifactHash,calculation.proof.promptTokens,calculation.proof.completionTokens,
              calculated,proofArtifact.hash,this.now());
          this.event(attempt.task_id,'allowance-documented-calculated',{attemptId,policy:calculation.authorization.policy,calculatedUnits:calculated,
            quoteArtifactHash:allowanceCalculation.quoteArtifactHash,responseArtifactHash:allowanceCalculation.responseArtifactHash,proofArtifactHash:proofArtifact.hash});
        }else if(calculation){
          this.event(attempt.task_id,'allowance-calculation-rejected',{attemptId,reason:calculation.reason,
            quoteArtifactHash:HASH.test(allowanceCalculation?.quoteArtifactHash||'')?allowanceCalculation.quoteArtifactHash:null,
            responseArtifactHash:HASH.test(allowanceCalculation?.responseArtifactHash||'')?allowanceCalculation.responseArtifactHash:null});
        }
        this.db.prepare('UPDATE attempt_allowances SET state=?,reported_units=?,estimated_units=?,charged_units=?,updated=? WHERE attempt_id=?').run(allowanceState,directReported,estimatedAllowanceUnits,chargedUnits,this.now(),attemptId);
        if((directReported!==null&&directReported>allowance.reserved_units)||(estimatedAllowanceUnits!==null&&estimatedAllowanceUnits>allowance.reserved_units)||
          (calculated!==null&&calculated>allowance.reserved_units)){
          this.db.prepare("UPDATE settings SET value='true' WHERE key='allowanceIncident'").run();
          this.event(attempt.task_id,'allowance-reservation-breach',{attemptId,reservedUnits:allowance.reserved_units,reportedAllowanceUnits:directReported,estimatedAllowanceUnits,
            ...(calculated!==null?{calculatedAllowanceUnits:calculated}:{})});
        }
        if(calculated===null)this.event(attempt.task_id,'allowance-'+allowanceState,{attemptId,reportedAllowanceUnits:directReported,estimatedAllowanceUnits});
      }else if(reportedAllowanceUnits!==null||estimatedAllowanceUnits!==null)fail('ALLOWANCE_RESERVATION_MISSING','Allowance usage cannot settle without its original reservation');
      else if(calculation)this.event(attempt.task_id,'allowance-calculation-rejected',{attemptId,reason:calculation.reason});
      this.event(attempt.task_id, state, { attemptId, reportedUsd }); return this.ledger(attempt.task_id);
    });
  }
  ledger(taskId) {
    const rows = taskId ? this.db.prepare('SELECT * FROM attempts WHERE task_id=? ORDER BY created,id').all(id(taskId)) : this.db.prepare('SELECT * FROM attempts ORDER BY created,id').all();
    return { requests: rows.length, reservedUsd: rows.reduce((s, a) => s + a.charged_usd, 0),
      reportedUsd: rows.reduce((s, a) => s + (a.reported_usd ?? 0), 0),
      unknownBillingRequests: rows.filter(a => a.state === 'dispatched' || a.state === 'unknown').length,
      budgetIncident: this.db.prepare("SELECT value FROM settings WHERE key='budgetIncident'").get().value === 'true', attempts: rows };
  }
  // ---- Wallet evidence (wallet-evidence.mjs). Unknown holds may be lowered, never raised, and only for attempts
  // dispatched after a stored baseline reading. Nothing here takes a lease or changes a task, fence or lease; every
  // write is one BEGIN IMMEDIATE transaction, the same lock claim, reserve, dispatch and settle use. ----
  walletDispatched(afterSeq) {
    const ids = this.db.prepare("SELECT detail FROM events WHERE kind='dispatched' AND seq>? ORDER BY seq").all(afterSeq).map(e => JSON.parse(e.detail).attemptId);
    const find = this.db.prepare('SELECT * FROM attempts WHERE id=?');
    return [...new Set(ids.filter(value => typeof value === 'string'))].map(value => find.get(value)).filter(Boolean);
  }
  walletSuspended(keyRef) {
    // One drift suspends its key for 24 h; two within seven days suspend it until a later operator review.
    const reviewed = this.db.prepare("SELECT coalesce(max(seq),0) AS seq FROM events WHERE kind='fleet-wallet-drift-reviewed'").get().seq;
    const drifts = this.db.prepare("SELECT detail,created FROM events WHERE kind='fleet-wallet-drift' AND seq>? AND created>?").all(reviewed, this.now() - 7 * 86400000)
      .filter(e => JSON.parse(e.detail).keyRef === keyRef);
    return drifts.some(e => e.created > this.now() - 86400000) || drifts.length >= 2;
  }
  walletSpan(reading, fallback, inRun) {
    // Ledger-versus-meter: since the first baseline of this key in the rolling day, the key meter may not have moved by
    // more than the ledger charges for the attempts dispatched since then. Otherwise the ledger is below real spend.
    const origin = this.db.prepare("SELECT seq,detail FROM events WHERE kind='fleet-wallet-baseline' AND created>=? ORDER BY seq").all(this.now() - 86400000)
      .map(e => ({ seq: e.seq, ...JSON.parse(e.detail) })).find(e => e.status === 'ok' && e.keyRef === reading.keyRef) || fallback;
    if (!origin) return null;
    const dKeyMicro = reading.keySpent - origin.keySpent, ledgerMicro = microUsd(this.walletDispatched(origin.seq).reduce((sum, a) => sum + a.charged_usd, 0));
    if (dKeyMicro >= 0 && dKeyMicro <= ledgerMicro + WALLET_POLICY.toleranceMicro) return null;
    const detail = { keyRef: reading.keyRef, originSeq: origin.seq, dKeyMicro, ledgerMicro, driftMicro: dKeyMicro - ledgerMicro, inRun };
    this.event(null, 'fleet-wallet-drift', detail); return detail;
  }
  recordWalletBaseline(reading) {
    return this.transaction(() => {
      const value = walletReading(reading);
      if (value.readAt > this.now()) fail('INVALID_WALLET_READING', 'A baseline reading cannot be newer than the ledger clock');
      this.walletSpan(value, null, false);
      this.event(null, 'fleet-wallet-baseline', { status: 'ok', ...value });
      return { seq: this.db.prepare('SELECT last_insert_rowid() AS seq').get().seq, suspended: this.walletSuspended(value.keyRef) };
    });
  }
  walletWindow(baselineSeq) {
    if (!Number.isSafeInteger(baselineSeq) || baselineSeq < 0) fail('INVALID_WALLET_RECONCILIATION', 'A stored baseline event sequence is required');
    const rejected = new Set(this.db.prepare("SELECT task_id,detail FROM events WHERE kind='gateway-rejection' AND seq>?").all(baselineSeq).map(e => e.task_id + ' ' + JSON.parse(e.detail).attemptId));
    return { maxSeq: this.db.prepare('SELECT coalesce(max(seq),0) AS seq FROM events').get().seq,
      busy: this.db.prepare("SELECT (SELECT count(*) FROM tasks WHERE status='leased')+(SELECT count(*) FROM attempts WHERE state IN ('reserved','dispatched')) AS n").get().n > 0,
      rows: this.walletDispatched(baselineSeq).map(a => ({ id: a.id, taskId: a.task_id, state: a.state, reserveUsd: a.reserve_usd, chargedUsd: a.charged_usd,
        reportedUsd: a.reported_usd, updated: a.updated, class: rejected.has(a.task_id + ' ' + a.id) ? 'rejected' : 'abandoned' })) };
  }
  reconcileWalletWindow({ baselineSeq, closing, quiescentSeq, reason } = {}) {
    if (!Number.isSafeInteger(baselineSeq) || !Number.isSafeInteger(quiescentSeq) || !Array.isArray(closing) || closing.length !== 2 ||
      typeof reason !== 'string' || !reason || reason.length > 100) fail('INVALID_WALLET_RECONCILIATION', 'A baseline, two closing readings, a quiescent sequence and a reason are required');
    const P = WALLET_POLICY;
    return this.transaction(() => {
      const now = this.now(), [first, second] = closing.map(walletReading);
      const stored = this.db.prepare("SELECT detail FROM events WHERE seq=? AND kind='fleet-wallet-baseline'").get(baselineSeq), baseline = stored ? JSON.parse(stored.detail) : null;
      if (baseline?.status !== 'ok') fail('WALLET_BASELINE_MISSING', 'Holds are lowered only inside a window opened by a stored wallet reading');
      const window = this.walletWindow(baselineSeq), holds = window.rows.filter(r => r.state === 'unknown' && r.reserveUsd > 0 && r.chargedUsd > 0);
      if (!holds.length) return { status: 'nothing' };
      const figures = {}, refuse = code => { this.event(null, 'fleet-wallet-reconcile-refused', { code, reason, baselineSeq, closing: [first, second], figures }); return { status: 'refused', code }; };
      if (this.walletSuspended(baseline.keyRef)) return refuse('WALLET_SUSPENDED');
      if (window.busy || this.db.prepare("SELECT count(*) AS n FROM events WHERE kind='dispatched' AND seq>?").get(quiescentSeq).n) return refuse('LEDGER_BUSY');
      if (first.keyRef !== baseline.keyRef || second.keyRef !== baseline.keyRef) return refuse('KEY_CHANGED');
      if (!(baseline.readAt <= first.readAt && first.readAt + P.stableGapMs <= second.readAt && second.readAt <= now && now - second.readAt <= P.maxReadingAgeMs)) return refuse('READINGS_STALE_OR_UNORDERED');
      if ([first, second].some(r => r.reserved > 0 || r.keyReserved > 0)) return refuse('PROVIDER_PENDING');
      if (first.keySpent !== second.keySpent) return refuse('NOT_STABLE');
      const dKey = second.keySpent - baseline.keySpent; figures.dKey = dKey;
      if (dKey < 0) return refuse('COUNTER_RESET');
      // A top-up shrinks the balance drop only. The key meter is the primary figure; a balance that contradicts it is refused.
      const dBal = baseline.balance - Math.min(first.balance, second.balance); figures.dBal = dBal;
      if (second.balance > first.balance || dBal < 0 || dBal < dKey - P.toleranceMicro) return refuse('CREDIT_DETECTED');
      // Positive control: the key meter must already show this window's own settled costs that are at least 120 s old.
      const paid = window.rows.filter(r => r.state === 'settled' && r.reportedUsd > 0), aged = paid.filter(r => r.updated <= first.readAt - P.settledAgeMs);
      const total = rows => rows.reduce((sum, r) => sum + microUsd(r.reportedUsd), 0);
      const settledAged = { count: aged.length, micro: total(aged) }, settledYoung = { count: paid.length - aged.length, micro: total(paid) - total(aged) };
      figures.settledAgedMicro = settledAged.micro;
      if (settledAged.micro === 0) return refuse('NO_POSITIVE_CONTROL');
      if (settledAged.micro > dKey + P.toleranceMicro) return refuse('METER_BEHIND');
      const drift = this.walletSpan(second, { seq: baselineSeq, ...baseline }, true);
      if (drift) { figures.driftMicro = drift.driftMicro; return refuse('LEDGER_BELOW_METER'); }
      // Every eligible unknown is capped at the whole bound, not given a share, so each charge and every hour, day,
      // week, month and per-workflow sum stays an upper bound. Young settled costs are simply not subtracted.
      const E = Math.max(dKey, dBal), boundMicro = Math.max(0, E - settledAged.micro) + P.toleranceMicro, boundUsd = boundMicro / 1e6;
      const status = this.db.prepare('SELECT status FROM tasks WHERE id=?');
      const eligible = holds.filter(h => TERMINAL.has(status.get(h.taskId)?.status) && first.readAt - h.updated >= (h.class === 'rejected' ? P.rejectedAgeMs : P.abandonedAgeMs));
      const lower = this.db.prepare("UPDATE attempts SET charged_usd=? WHERE id=? AND state='unknown' AND charged_usd=?"), attemptIds = [];
      const readings = [first, second].map(r => ({ keySpent: r.keySpent, balance: r.balance, readAt: r.readAt })); let loweredUsd = 0;
      for (const hold of eligible) {
        if (microUsd(hold.chargedUsd) <= boundMicro) continue;
        if (!(boundUsd < hold.chargedUsd) || Number(lower.run(boundUsd, hold.id, hold.chargedUsd).changes) !== 1) fail('WALLET_RECONCILE_CONFLICT', 'An unknown hold changed while it was being lowered');
        attemptIds.push(hold.id); loweredUsd += hold.chargedUsd - boundUsd;
        this.event(hold.taskId, 'hold-reconciled', { attemptId: hold.id, class: hold.class, reserveUsd: hold.reserveUsd, beforeUsd: hold.chargedUsd, afterUsd: boundUsd, boundMicro,
          baseline: { seq: baselineSeq, keySpent: baseline.keySpent, balance: baseline.balance, readAt: baseline.readAt }, closing: readings, dKey, dBal, settledAgedMicro: settledAged.micro, reason });
      }
      const beforeUsd = holds.reduce((sum, h) => sum + h.chargedUsd, 0), deferred = holds.length - eligible.length;
      this.event(null, 'fleet-wallet-reconciled', { keyRef: baseline.keyRef, baselineSeq, closing: [first, second], dKey, dBal, E, settledAged, settledYoung,
        eligible: eligible.length, deferred, lowered: attemptIds.length, boundMicro, beforeUsd, afterUsd: beforeUsd - loweredUsd, attemptIds, policy: P, reason });
      return { status: 'reconciled', lowered: attemptIds.length, deferred, loweredUsd, boundUsd };
    });
  }
  reviewWalletDrift({ operatorId, evidence } = {}) {
    id(operatorId);
    if (typeof evidence !== 'string' || !evidence.trim() || evidence.length > 4000) fail('REVIEW_REQUIRED', 'A bounded operator explanation is required');
    return this.transaction(() => { this.event(null, 'fleet-wallet-drift-reviewed', { operatorId, evidence }); return true; });
  }
  allowanceLedger(taskId) {
    const rows=taskId?this.db.prepare('SELECT * FROM attempt_allowances WHERE task_id=? ORDER BY created,attempt_id').all(id(taskId)):
      this.db.prepare('SELECT * FROM attempt_allowances ORDER BY created,attempt_id').all();
    const sum=(items,key)=>items.reduce((total,row)=>total+(row[key]??0),0),unknown=rows.filter(row=>['dispatched','unknown'].includes(row.state));
    const calculations=this.db.prepare(`SELECT coalesce(sum(calculated_units),0) AS units,count(*) AS requests FROM allowance_calculations${taskId?' WHERE task_id=?':''}`).get(...(taskId?[id(taskId)]:[]));
    const rejected=this.events(taskId).filter(event=>event.kind==='allowance-calculation-rejected');
    return {requests:rows.length,reservedUnits:sum(rows,'charged_units'),reportedUnits:sum(rows,'reported_units'),estimatedUnits:sum(rows,'estimated_units'),
      calculatedUnits:calculations.units,calculatedAllowanceRequests:calculations.requests,calculationRejectedRequests:rejected.length,
      unknownAllowanceRequests:unknown.length,unknownUnits:sum(unknown,'charged_units'),pendingUnits:sum(rows.filter(row=>row.state==='reserved'),'charged_units'),
      rollingDayUnits:sum(rows.filter(row=>row.created>=this.now()-86400000),'charged_units'),
      rollingWeekUnits:sum(rows.filter(row=>row.created>=this.now()-7*86400000),'charged_units'),
      incident:this.db.prepare("SELECT value FROM settings WHERE key='allowanceIncident'").get().value==='true',limits:ALLOWANCE_LIMITS,attempts:rows};
  }
  allowanceCalculations(taskId) {
    const parameters=taskId?[id(taskId)]:[];
    const clause=taskId?' WHERE attempt_id IN (SELECT id FROM attempts WHERE task_id=?)':'';
    const authorizations=this.db.prepare('SELECT * FROM allowance_calculation_authorizations'+clause+' ORDER BY created,attempt_id').all(...parameters);
    const dispatches=this.db.prepare('SELECT * FROM allowance_calculation_dispatches'+clause+' ORDER BY dispatched_at,attempt_id').all(...parameters);
    const calculations=this.db.prepare('SELECT * FROM allowance_calculations'+(taskId?' WHERE task_id=?':'')+' ORDER BY created,attempt_id').all(...parameters);
    const rejected=this.events(taskId).filter(event=>event.kind==='allowance-calculation-rejected');
    return {authorizations,dispatches,calculations,rejected};
  }
  backfillLegacyAllowance({attemptId,model,reservedUnits,evidence}={}) {
    id(attemptId);units(reservedUnits,'reservedUnits');
    if(reservedUnits===0)fail('INVALID_ALLOWANCE_BACKFILL','Legacy free requests require a positive conservative allowance hold');
    if(typeof model!=='string'||!/^free\/[A-Za-z0-9][A-Za-z0-9_.:-]{0,194}$/.test(model))fail('INVALID_ALLOWANCE_BACKFILL','Legacy allowance backfill is restricted to exact free model IDs');
    const evidenceText=json(evidence);
    if(evidence==null||(typeof evidence==='string'?!evidence.trim():typeof evidence!=='object'||Array.isArray(evidence)||Object.keys(evidence).length===0)||Buffer.byteLength(evidenceText)>4000)fail('INVALID_ALLOWANCE_BACKFILL','Bounded dispatch/model provenance is required');
    return this.transaction(()=>{
      const attempt=this.db.prepare('SELECT * FROM attempts WHERE id=?').get(attemptId);
      if(!attempt||!['dispatched','unknown','settled'].includes(attempt.state)||!this.events(attempt.task_id).some(e=>e.kind==='dispatched'&&e.detail.attemptId===attemptId))fail('INVALID_ALLOWANCE_BACKFILL','Only a durably dispatched original attempt may receive a legacy hold');
      const old=this.db.prepare('SELECT * FROM attempt_allowances WHERE attempt_id=?').get(attemptId);
      if(old){if(!old.legacy||old.model!==model||old.reserved_units!==reservedUnits||old.evidence!==evidenceText)fail('ALLOWANCE_BACKFILL_CONFLICT','Existing allowance history cannot be replaced');return this.allowanceLedger(attempt.task_id);}
      this.db.prepare("INSERT INTO attempt_allowances(attempt_id,task_id,workflow_id,state,reserved_units,charged_units,period_key,model,evidence,legacy,created,updated) VALUES (?,?,?,'unknown',?,?,'legacy-unresolved',?,?,1,?,?)").run(attemptId,attempt.task_id,attempt.workflow_id,reservedUnits,reservedUnits,model,evidenceText,attempt.created,this.now());
      this.event(attempt.task_id,'allowance-legacy-backfilled',{attemptId,model,reservedUnits,evidence});return this.allowanceLedger(attempt.task_id);
    });
  }
}
