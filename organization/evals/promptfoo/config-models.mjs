// Reads promptfooconfig.yaml as text (no YAML dependency) and returns the model of every provider entry.
// An entry that is not `openai:chat:<model>` is returned whole, so it fails the free/ check instead of slipping by.
export function configModels(text) {
  const out = []; let section = null;
  for (const line of text.split('\n')) {
    const top = line.match(/^([A-Za-z_]+):/); if (top) section = top[1];
    if (section !== 'providers' || top) continue;
    const m = line.match(/^\s*-\s*(?:id:\s*)?['"]?([^'"\s#]+)/); if (m) out.push(m[1].replace(/^openai:chat:/, ''));
  }
  return out;
}
export const baseUrls = (text) => [...text.matchAll(/^\s*apiBaseUrl:\s*['"]?([^'"\s#]+)/gm)].map((m) => m[1]);
