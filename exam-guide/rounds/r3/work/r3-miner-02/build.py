import json
D="OSHA definitions (1926.32)"; F="Fire and hot work (Subpart F)"; C="Confined spaces (Subpart AA)"
S="Scaffolds (Subpart L)"; M="Fall protection (Subpart M)"; L="Ladders and stairs (Subpart X)"
P="PPE and health"; E="Excavations (Subpart P)"; B="Book and code facts"
T="1926.150(c)(1)(x) Table F-1"
rows=[
# 1926.32
(D,"Approved: sanctioned, endorsed, accredited, certified or accepted as satisfactory by a duly constituted, nationally recognized authority or agency.","1926.32(c)","","Approved"),
(D,"Employer means a contractor or subcontractor under the Construction Safety Act and Part 1926.","1926.32(k)","","Employer"),
(D,"Employee means every laborer or mechanic under the Act, whatever contract relationship is claimed with the contractor or subcontractor who hired them.","1926.32(j)","","Employee"),
(D,"Construction work means construction, alteration and/or repair work, including painting and decorating.","1926.32(g)","","Construction work"),
(D,"Defect: any characteristic or condition that tends to weaken or reduce the strength of the tool, object or structure it is part of.","1926.32(h)","","Defect"),
(D,"Hazardous substance: explosive, flammable, poisonous, corrosive, oxidizing, irritating or otherwise harmful substance likely to cause death or injury.","1926.32(l)","","Hazardous substance"),
(D,"Suitable means that which fits and has the qualities to meet a given purpose, occasion, condition, function or circumstance.","1926.32(s)","","Suitable"),
(D,"Qualified (1926.32 general definition): recognized degree, certificate or professional standing, or extensive knowledge, training and experience, and has shown ability to solve problems in the subject.","1926.32(m)","Guide cites the qualified definition to 1926.450(b) only; the Part 1926 general definition is 1926.32(m).","Qualified"),
(D,"The Act in Part 1926 means section 107 of the Contract Work Hours and Safety Standards Act, commonly called the Construction Safety Act.","1926.32(a)","","The Act (Part 1926)"),
(D,"Competent person in the confined space rule uses the same wording as 1926.32(f): identifies existing and predictable hazards and is authorized to take prompt corrective measures.","1926.1202","","Competent person (Subpart AA)"),
(D,"Asbestos competent person: meets 1926.32(f), can identify asbestos hazards and select the control strategy; for Class I and II work, trained to EPA Model Accreditation Plan level.","1926.1101(b)","","Competent person (asbestos)"),
# 1926.20 / .21 / .23
(B,"First aid services and provisions for medical care must be made available by the employer for every employee covered by Part 1926.","1926.23","","First aid duty"),
(B,"Training duty: the employer must instruct each employee to recognize and avoid unsafe conditions and know the regulations for the work environment.","1926.21(b)(2)","","Employer training duty"),
(B,"The employer should use the safety and health training programs the Secretary of Labor provides (a recommendation, 'should').","1926.21(b)(1)","",""),
(B,"Safety programs are the employer's responsibility to start and maintain; job sites, materials and equipment get frequent, regular inspections by competent persons the employer designates.","1926.20(b)(1),(2)","",""),
# Hierarchy of controls (book text)
(P,"Respiratory hazards: first prevent contamination with engineering controls (enclosure, ventilation, substitution of less toxic materials); respirators only when those are not feasible or being installed.","1910.134(a)(1)","","Respirator vs engineering controls"),
(P,"Air contaminants: administrative or engineering controls first whenever feasible; protective equipment only when those controls cannot achieve full compliance.","1926.55(b)","","Control order for air contaminants"),
(P,"In a permit space, PPE is provided only insofar as feasible engineering and work-practice controls do not adequately protect employees.","1926.1204(d)(4)","",""),
(P,"PPE is not a control under the confined space rule; control means reducing a hazard by engineering methods such as ventilation.","1926.1202 (Control)","","Control (Subpart AA)"),
# Fire Table F-1
(F,"Class A fire: wood, paper and trash having glowing embers (ordinary combustibles, triangle symbol).","%s"%T,"","Class A fire"),
(F,"Class B fire: flammable liquids, such as gasoline, oil, paints and grease (square symbol).",T,"","Class B fire"),
(F,"Class C fire: electrical equipment (circle symbol).",T,"","Class C fire"),
(F,"Class D fire: combustible metals (star symbol); use special extinguishing agents approved by recognized testing laboratories.",T,"","Class D fire"),
(F,"Water-type extinguishers (stored pressure, cartridge, pump tank, soda acid): Class A only; NO for Class B and Class C fires.",T,"","Water extinguisher"),
(F,"Foam extinguisher: Class A and Class B fires; NOT Class C (electrical).",T,"","Foam extinguisher"),
(F,"Carbon dioxide (CO2) extinguisher: Class B and Class C fires; not Class A, though it will control small surface fires.",T,"","CO2 extinguisher"),
(F,"Sodium or potassium bicarbonate dry chemical: Class B and C; not Class A (controls small surface fires only). Multipurpose ABC dry chemical: A, B and C.",T,"","Dry chemical extinguisher"),
(F,"Extinguisher range: water types and foam 30 to 40 ft; carbon dioxide 3 to 8 ft; dry chemical 5 to 20 ft.",T,"","Extinguisher range"),
(F,"CO2 extinguisher maintenance: weigh semiannually. Stored-pressure water: check air pressure gauge monthly. Soda acid, foam, pump tank: discharge and recharge annually.",T,"","Extinguisher maintenance"),
(F,"Operation: CO2 and stored-pressure units, pull pin and squeeze; soda acid and foam, turn upside down; cartridge water, turn upside down and bump.",T,"",""),
(F,"Table F-1 is placed in 1926.150(c)(1)(x) as a guide for selecting portable extinguishers.","1926.150(c)(1)(x)","Guide cites Table F-1 as 1926.151; the regulation places it at 1926.150(c)(1)(x) (NSC book prints it near 1926.151).",""),
(F,"One 55-gallon open drum of water with two fire pails may replace a 2A-rated fire extinguisher.","1926.150(c)(1)(ii)","","55 gal drum substitute"),
(F,"A 1/2 in garden hose up to 100 ft with nozzle, 5 gpm minimum and 30 ft stream range, may replace a 2A extinguisher.","1926.150(c)(1)(iii)","","Garden hose substitute"),
(F,"Fire extinguishers used must be listed or approved by a nationally recognized testing laboratory.","1926.150(c)(1)(ix)","",""),
(F,"As warranted by the project, the employer provides a trained and equipped fire brigade.","1926.150(a)(5)","",""),
(F,"Fire protection program is the employer's duty for all phases; firefighting equipment provided with no delay as fire hazards occur.","1926.150(a)(1)","",""),
(F,"Water supply of enough volume, duration and pressure must be available as soon as combustible materials accumulate.","1926.150(b)(1)","",""),
(F,"Smoking prohibited near fire-hazard operations, posted 'No Smoking or Open Flame'.","1926.151(a)(3)","",""),
(F,"Battery lighting used with flammable gases or liquids must be approved for hazardous locations.","1926.151(a)(4)","",""),
(F,"Weeds and grass in open yard storage must be kept down; land with underground fire danger not used for combustible storage.","1926.151(c)(3),(4)","",""),
# Confined spaces
(C,"Before work begins, each employer must have a competent person identify all confined spaces employees may work in and which are permit spaces.","1926.1203(a)","","Confined space survey"),
(C,"Permit spaces: inform exposed employees by danger signs, e.g. 'DANGER, PERMIT-REQUIRED CONFINED SPACE, DO NOT ENTER', or equally effective means.","1926.1203(b)(1)","","Permit space sign"),
(C,"An employer whose employees will enter a permit space must have a written permit space program, available before and during entry.","1926.1203(d)","",""),
(C,"Attendant: stationed outside one or more permit spaces, assesses status of authorized entrants and performs 1926.1209 duties.","1926.1202","","Attendant"),
(C,"Authorized entrant: an employee authorized by the entry supervisor to enter a permit space.","1926.1202","","Authorized entrant"),
(C,"Entry supervisor: qualified person (employer, foreman, crew chief) who checks acceptable entry conditions, authorizes and oversees entry, and terminates it. May also serve as attendant or entrant if trained.","1926.1202","","Entry supervisor"),
(C,"Entry occurs as soon as any part of the entrant's body breaks the plane of an opening into the permit space.","1926.1202","","Entry"),
(C,"Hazardous atmosphere: flammable gas over 10% of LFL; combustible dust at LFL (obscures vision at 5 ft); oxygen under 19.5% or over 23.5%; over a PEL; IDLH.","1926.1202","","Hazardous atmosphere"),
(C,"Permit-required confined space: hazardous atmosphere potential, engulfment material, inwardly converging walls or tapering floor that could trap or asphyxiate, or any other serious hazard.","1926.1202","","Permit-required confined space"),
(C,"Non-permit confined space: meets the confined space definition but none of the permit space hazards.","1926.1202","","Non-permit confined space"),
(C,"IDLH: any condition that would stop unaided escape from a permit space and threatens life or causes irreversible health effects.","1926.1202","","IDLH"),
(C,"Inerting displaces the atmosphere with a noncombustible gas such as nitrogen; it produces an IDLH oxygen-deficient atmosphere.","1926.1202","","Inerting"),
(C,"Lower flammable (explosive) limit: the minimum concentration of a substance in air needed for an ignition source to cause flame or explosion.","1926.1202","","LFL / LEL"),
(C,"Hot work: operations that can provide an ignition source, such as riveting, welding, cutting, burning and heating.","1926.1202","","Hot work"),
(C,"Host employer owns or manages the property; controlling contractor has overall responsibility for construction at the site; entry employer decides its employees will enter.","1926.1202","","Host vs controlling contractor"),
(C,"Retrieval system: retrieval line, chest or full body harness (wristlets or anklets if appropriate), and a lifting device or anchor, used for non-entry rescue.","1926.1202","","Retrieval system"),
(C,"Non-entry rescue (usually by the attendant) is required unless retrieval equipment increases overall risk or would not help; otherwise designate an entry rescue service.","1926.1211(c)","","Non-entry rescue"),
(C,"Retrieval line attached at center of back near shoulder level or above the head; a mechanical device is required for vertical permit spaces more than 5 ft deep.","1926.1211(c)(1),(2)","","Mechanical retrieval device"),
(C,"Rescue team members practice permit space rescue at least once every 12 months with dummies, manikins or persons; at least one member holds current first aid and CPR.","1926.1211(b)(3),(4)","","Rescue practice"),
(C,"Atmospheric test order: oxygen first, then combustible gases and vapors, then toxic gases and vapors.","1926.1204(e)(3)","","Air test order"),
(C,"Continuous atmospheric monitoring required unless continuous equipment is not commercially available or periodic monitoring is shown sufficient.","1926.1204(e)(2)","",""),
(C,"At least one attendant stays outside the permit space for the whole entry; one attendant may cover several spaces if duties can be done for each.","1926.1204(f)","",""),
(C,"Attendant remains outside until relieved by another attendant, keeps an accurate count of entrants, and performs no duties that interfere with protecting entrants.","1926.1209(c),(d),(j)","","Attendant duties"),
(C,"Attendant orders evacuation on a prohibited condition, behavioral effects, outside danger, or inability to do duties; summons rescue when entrants may need help.","1926.1209(f),(g)","",""),
(C,"Entry supervisor signs the entry permit before entry begins; the permit is posted at the entry portal or made available to entrants.","1926.1205(b),(c)","","Entry permit signature"),
(C,"Entry permit duration may not exceed the time needed to complete the task or job on the permit.","1926.1205(d)","","Permit duration"),
(C,"Canceled entry permits are kept at least 1 year; the permit space program is reviewed within 1 year after each entry.","1926.1205(f); 1926.1204(n)","","Canceled permit retention"),
(C,"Entrants exit immediately when ordered by the attendant or entry supervisor, on warning signs or symptoms, on a prohibited condition, or when an evacuation alarm sounds.","1926.1208(e)","",""),
(C,"Alternate entry procedures allowed only when continuous forced air ventilation alone keeps the space safe, supported by monitoring data and a written certification.","1926.1203(e)","","Alternate procedures"),
(C,"Under alternate procedures, a job-made personnel hoist needs written approval by a registered professional engineer before use.","1926.1203(e)(2)(viii)","",""),
(C,"Confined space training: before first assigned, before duty changes, on new hazards, or on procedure deviations; records list employee, trainers and dates.","1926.1207(b),(d)","",""),
(C,"Forced air ventilation of hazards does not count as eliminating or isolating them for reclassifying a permit space as non-permit.","1926.1203(g)(2) note","",""),
(C,"A competent person reevaluates a non-permit space when use or configuration changes might increase hazards, and reclassifies it if needed.","1926.1203(f)","",""),
(C,"If an injured entrant was exposed to a substance needing an SDS on site, the SDS goes to the treating medical facility.","1926.1211(d)","",""),
(C,"Employers must consult affected employees and their representatives on developing and running the permit space program.","1926.1212(a)","",""),
(C,"Double block and bleed: close and lock or tag two in-line valves and open and lock or tag a drain or vent valve between them.","1926.1202","","Double block and bleed"),
(C,"Blanking or blinding: absolute closure of a pipe, line or duct with a solid plate (spectacle or skillet blind) that holds full line pressure without leakage.","1926.1202","","Blanking or blinding"),
# Fall protection defs
(M,"Body harness: straps that distribute fall arrest forces over at least the thighs, pelvis, waist, chest and shoulders.","1926.500(b)","","Body harness"),
(M,"Rope grab: a deceleration device that travels on a lifeline and locks by friction to arrest a fall (inertial or cam/lever locking).","1926.500(b)","","Rope grab"),
(M,"Anchorage: a secure point of attachment for lifelines, lanyards or deceleration devices.","1926.500(b)","","Anchorage"),
(M,"Self-retracting lifeline/lanyard: drum-wound line that pays out and retracts under slight tension, then locks the drum automatically when a fall begins.","1926.500(b)","","Self-retracting lifeline"),
(M,"Safety-monitoring system: a competent person is responsible for recognizing and warning employees of fall hazards.","1926.500(b)","","Safety-monitoring system"),
(M,"Warning line system: barrier on a roof warning of an unprotected edge and marking an area where roofing may proceed without guardrail, belt or net.","1926.500(b)","","Warning line system"),
(M,"Subpart M does not apply to inspections, investigations or assessments of workplace conditions before construction starts or after all construction work is complete.","1926.500(a)(1)","","Subpart M exception"),
(M,"Roof: exterior top surface of a building; not floors or formwork temporarily on top of an unfinished building.","1926.500(b)","","Roof"),
(M,"Lanyard: flexible rope, wire rope or strap, generally with a connector at each end, linking the belt or harness to a deceleration device, lifeline or anchorage.","1926.500(b)","","Lanyard"),
(M,"Failure (Subpart M and L): load refusal, breakage or separation of component parts; load refusal is where ultimate strength is exceeded.","1926.500(b); 1926.450(b)","","Failure"),
(M,"Lower levels include ground, floors, platforms, ramps, runways, excavations, pits, tanks, material, water and equipment.","1926.500(b)","","Lower levels"),
(M,"Equivalent: alternative designs, materials or methods the employer can show give equal or greater safety than those in the standard.","1926.500(b)","","Equivalent"),
(M,"Guardrail system: a barrier erected to prevent employees from falling to lower levels.","1926.500(b)","","Guardrail system"),
(M,"Low-slope roof: slope 4 in 12 or less; steep roof: slope greater than 4 in 12.","1926.500(b)","",""),
# Scaffold defs
(S,"Scaffold: any temporary elevated platform, supported or suspended, and its supporting structure (including anchorage points), used for employees, materials or both.","1926.450(b)","","Scaffold"),
(S,"Supported scaffold: platforms on outrigger beams, brackets, poles, legs, uprights, posts, frames or similar rigid support. Suspension scaffold: platforms hung by ropes or non-rigid means.","1926.450(b)","","Supported vs suspension"),
(S,"Subpart L covers all scaffolds but not crane or derrick suspended personnel platforms; aerial lifts are covered only by 1926.453.","1926.450(a)","","Subpart L scope"),
(S,"Ladder jack scaffold: platform resting on brackets attached to ladders. Pump jack: platform on vertical poles with movable brackets.","1926.450(b)","","Ladder jack / pump jack"),
(S,"Roof bracket scaffold: rooftop supported scaffold with a platform resting on angular-shaped supports.","1926.450(b)","","Roof bracket scaffold"),
(S,"Crawling board (chicken ladder): supported scaffold of a plank with cleats for footing on sloped surfaces such as roofs.","1926.450(b)","","Crawling board"),
(S,"Top plate bracket scaffold: brackets hook over or attach to the top of a wall; used in residential construction for setting trusses.","1926.450(b)","","Top plate bracket scaffold"),
(S,"Maximum intended load: total of all persons, equipment, tools, materials, transmitted and other loads reasonably expected on a scaffold at one time.","1926.450(b)","","Maximum intended load"),
(S,"Rated load: manufacturer's specified maximum load for a hoist or for a scaffold or scaffold component.","1926.450(b)","","Rated load"),
(S,"Bearer (putlog): horizontal transverse member the platform rests on. Runner (ledger or ribbon): lengthwise horizontal member that may support bearers.","1926.450(b)","","Bearer / runner"),
(S,"Cleat (scaffold): structural block at a platform end that keeps it from slipping off supports; also gives footing on crawling boards.","1926.450(b)","","Cleat (scaffold)"),
(S,"Exposed power lines: lines accessible to employees and not shielded from contact; extension cords and power tool cords are not included.","1926.450(b)","","Exposed power lines"),
(S,"Lean-to scaffold: kept erect by tilting it against a building. Shore scaffold: placed against a building and held by props. Both are prohibited.","1926.450(b); 1926.451(f)(2)","","Lean-to / shore scaffold"),
(S,"Walkway: part of a scaffold platform used only for access, not as a work level.","1926.450(b)","","Walkway"),
(S,"Two-point suspension scaffold (swing stage): platform on stirrups hung by two ropes from overhead supports, able to be raised and lowered.","1926.450(b)","","Swing stage"),
(S,"Unstable objects (such as barrels, boxes, loose brick, concrete blocks) are not a safe base for scaffolds, platforms or employees.","1926.450(b)","","Unstable objects"),
# Ladder defs
(L,"Cleat (ladder): crosspiece of rectangular section placed on edge for stepping. Single-cleat ladder: two side rails joined by cleats, rungs or steps.","1926.1050(b)","","Cleat / single-cleat ladder"),
(L,"Double-cleat ladder: like a single-cleat ladder but with a center rail for simultaneous two-way traffic.","1926.1050(b)","","Double-cleat ladder"),
(L,"Job-made ladder: built by employees, typically on site, not commercially made.","1926.1050(b)","","Job-made ladder"),
(L,"Fixed ladder: integral to a structure, cannot be readily moved. Side-step: step sideways off at top. Through: step through the rails at top.","1926.1050(b)","","Fixed ladder types"),
(L,"Single-rail ladder: portable ladder with rungs, cleats or steps on one rail instead of two.","1926.1050(b)","","Single-rail ladder"),
(L,"Stairway unprotected side: no stairrail system or wall 36 in or more high; landing or ladder platform edge: no wall or guardrail at least 39 in.","1926.1050(b)","","Unprotected stair edge"),
(L,"Nosing: part of a tread projecting past the riser face below. Tread depth: front to back, excluding nosing.","1926.1050(b)","","Nosing / tread depth"),
(L,"Riser height: vertical distance from top of one tread to top of the next higher tread or landing.","1926.1050(b)","","Riser height"),
(L,"Lower levels (Subpart X) exclude the surface the employee falls from.","1926.1050(b)","",""),
# Excavation defs
(E,"Benching: cutting excavation sides into one or more horizontal steps, usually with vertical or near-vertical faces between levels.","1926.650(b)","","Benching"),
(E,"Cave-in: soil or rock separating from an excavation side, or lost from under a shield, moving suddenly enough to bury or trap a person.","1926.650(b)","","Cave-in"),
(E,"Kickout: accidental release or failure of a cross brace.","1926.650(b)","","Kickout"),
(E,"Sheeting: shoring members that retain the earth, supported by other members; closely spaced uprights are often called sheeting.","1926.650(b)","","Sheeting"),
(E,"Uprights: vertical shoring members against the earth. Wales: horizontal members parallel to the face. Cross braces: horizontal members perpendicular to the sides.","1926.650(b)","","Uprights / wales / cross braces"),
(E,"Shield (trench box): structure able to withstand cave-in forces to protect employees inside; may be premanufactured or job-built.","1926.650(b)","","Shield"),
(E,"Tabulated data: tables and charts approved by a registered professional engineer to design and build a protective system.","1926.650(b)","","Tabulated data"),
(E,"Stable rock: natural solid mineral that can be dug with vertical sides and stays intact while exposed.","1926.650(b)","","Stable rock"),
(E,"Structural ramp: built of steel or wood, usually for vehicles; soil or rock ramps are not structural ramps.","1926.650(b)","","Structural ramp"),
(E,"Registered professional engineer: registered in the state where the work is done; any state's PE may approve manufactured protective system designs.","1926.650(b)","","Registered PE"),
(E,"Hazardous atmosphere (excavation): explosive, flammable, poisonous, corrosive, oxidizing, irritating, oxygen deficient, toxic or otherwise harmful, may cause death, illness or injury.","1926.650(b)","",""),
(E,"Accepted engineering practices: requirements compatible with standards of practice required by a registered professional engineer.","1926.650(b)","",""),
# Asbestos defs
(P,"Asbestos excursion limit: 1.0 fiber per cc averaged over 30 minutes (TWA limit is 0.1 f/cc over 8 hours).","1926.1101(c)(2)","","Asbestos excursion limit"),
(P,"Asbestos disturbance: disrupting, crumbling or pulverizing ACM or making visible debris; never more than fits in one glove bag or waste bag 60 x 60 in.","1926.1101(b)","","Asbestos disturbance"),
(P,"Intact ACM: has not crumbled, been pulverized or deteriorated so the asbestos is no longer likely bound in its matrix.","1926.1101(b)","","Intact (asbestos)"),
(P,"HEPA filter: traps at least 99.97% of 0.3 micrometer particles.","1926.1101(b)","","HEPA filter"),
(P,"Amended water: water with a surfactant (wetting agent) added so it penetrates ACM better.","1926.1101(b)","","Amended water"),
(P,"Asbestos fiber: particle 5 micrometers or longer with a length-to-diameter ratio of at least 3 to 1.","1926.1101(b)","","Asbestos fiber"),
(P,"Aggressive method: sanding, abrading, grinding or any method that breaks, crumbles or disintegrates intact ACM.","1926.1101(b)","","Aggressive method"),
(P,"Critical barrier: plastic layers sealed over all openings into the work area, or similar barrier, to keep airborne asbestos from migrating.","1926.1101(b)","","Critical barrier"),
(P,"Negative initial exposure assessment: employer shows exposure during an operation is expected to stay consistently below the PELs.","1926.1101(b)","","Negative exposure assessment"),
(P,"Asbestos removal includes demolition operations; renovation means modifying any existing structure or part of it.","1926.1101(b)","",""),
]
out=[]
for i,(sec,fact,src,conf,item) in enumerate(rows,1):
    assert len(fact.split())<=30,(fact,len(fact.split()))
    assert "—" not in fact and "–" not in fact
    d={"id":"r3-miner-02-%03d"%i,"ch":14,"section":sec,"fact":fact,"src":src,"conflict":conf}
    if item: d["item"]=item
    out.append(d)
for d in out:
    if d["item"] if "item" in d else False: pass
# min/max entries
mm={"Extinguisher range":None}
for d in out:
    if d.get("item")=="55 gal drum substitute": d["mm"]={"item":"Water drum replacing a 2A extinguisher","min":"55 gal with 2 fire pails","max":""}
    if d.get("item")=="Garden hose substitute": d["mm"]={"item":"Garden hose replacing a 2A extinguisher","min":"5 gpm, 30 ft stream","max":"100 ft long, 1/2 in"}
    if d.get("item")=="Mechanical retrieval device": d["mm"]={"item":"Vertical permit space needing a mechanical retrieval device","min":"over 5 ft deep","max":""}
    if d.get("item")=="Rescue practice": d["mm"]={"item":"Permit space rescue practice","min":"","max":"every 12 months"}
    if d.get("item")=="Canceled permit retention": d["mm"]={"item":"Keep canceled entry permits","min":"1 year","max":""}
    if d.get("item")=="Hazardous atmosphere": d["mm"]={"item":"Flammable gas in a permit space","min":"","max":"10% of LFL"}
    if d.get("item")=="Asbestos excursion limit": d["mm"]={"item":"Asbestos excursion limit (30 min)","min":"","max":"1.0 f/cc"}
json.dump(out,open("rounds/r3/facts/r3-miner-02.json","w"),indent=1,ensure_ascii=False)
print(len(out))
