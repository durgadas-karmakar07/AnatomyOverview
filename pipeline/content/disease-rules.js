// The word rules by which sentences are chosen for the story of a disease (disease-story.js).
//
// Only words of the sources are looked at here; nothing in this file is ever shown.

/** The steps of each kind of story, in the order they are shown. */
export const STORIES = {
  infection: ['entry', 'spread', 'harm', 'treatment'],
  cancer: ['start', 'spread', 'harm', 'treatment'],
  illness: ['start', 'travel', 'harm', 'treatment'],
  microbe: ['home', 'help', 'entry', 'spread', 'harm', 'treatment'],
}

/** The step to try when an article has nothing for the usual one. */
export const INSTEAD = { infection: { entry: 'start' } }

/** The kind of story each group of pages tells. */
export const STORY_OF_GROUP = {
  infections: 'infection',
  cancers: 'cancer',
  'cancer-basics': 'cancer',
  heart: 'illness',
  other: 'illness',
  microbes: 'microbe',
}

const anyOf = (lines) => lines.join('|')

/** Headings whose text never belongs in a story, at any level. */
export const OTHER_HEADINGS = new RegExp(
  `^(${anyOf([
    'history|etymology|names?|naming|terminology|definitions?|epidemiology|society|culture',
    'art\\b|law|stigma|research|other animals|veterinary|animals|use in|uses?$|applications?',
    'biological (weapon|warfare)|see also|notes|references|citations|sources|footnotes',
    'further reading|external links|bibliography|notable|economics?|costs?|awareness',
    'clinical trials?|evolution|taxonomy|nomenclature|genome|genomics|epigenetics|screening',
    'detection|laborator|imaging|medical imaging|histopathology|staging|grading|biomarkers',
    'criteria|prognosis|survival|outbreaks?|list of|lawsuits|united|north america|india|china',
    'africa|asia|europe|americas?|australia|canada|japan|trends|global|campaigns|vaccines?$',
    'public health|vaccination|prevention|infection control|in popular|legal|ethic|controvers',
    'host species|reservoir|climate|industr|commercial|food production|safety|strains?$',
    'model organism|biotechnology|metabolic engineering|identification|microbiology$',
    'cell culture|risk factors?|differential|biopsy|immunology|environmental|post-?mortem',
    'forensic|mechanism of action|virulence|antigenic|serolog|special populations|pregnancy',
    'meninges$|brain matter|spinal cord and',
  ])})`,
  'i',
)

/** Years belong to history and statistics. */
export const YEARS = /\b(1[5-9]|20)\d\d(s|\b)/

/** What a sentence talks about besides, with the points it loses for that. */
export const MINUS = [
  // Numbers of people.
  [
    -4,
    /\d\s?(%|percent|per cent)|\b(million|billion|percent|per cent|per year|each year|annually|worldwide|globally|estimated|incidence|prevalence|mortality|survival rates?|death rate|per 100,000|one in|out of \d+|a quarter of|half of)\b/i,
  ],
  // Research.
  [
    -5,
    /\b(stud(y|ies)|research(ers?)?|trials?|meta-analys[ie]s|evidence|hypothes\w+|theor(y|ies)|experiment\w*|in vitro|in vivo|scientists?|investigat\w+|proposed|thought to|suggest\w*|controvers\w+|unclear|unknown|little is known|(fully|well|completely) understood|reported|according to|discovered|debated?|ongoing|fears|idea|proved|proven|widespread beliefs?)\b/i,
  ],
  // Offices and countries.
  [
    -5,
    /\b(WHO|CDC|FDA|NICE|NHS|World Health Organization|guidelines?|approved|licen[cs]ed|countr(y|ies)|United States|U\.S\.|US|UK|United Kingdom|Europe\w*|Africa\w*|Asia\w*|America\w*|India\w*|China|Chinese|Japan\w*|Australia\w*|government|programs?|programmes?|campaigns?|insurance|costs?|market|awareness)\b/,
  ],
  // The laboratory.
  [
    -3,
    /\b(culture[ds]?|agar|assay|PCR|stain(ing|ed)?|genes?|genom\w+|genotypes?|mutations?|alleles?|receptors?|kinases?|cytokines?|interleukins?|chromosom\w+|phosphorylat\w+|proteins?|enzymes?|plasmids?|antigens?|signal(l)?ing|pathways?|transcription\w*|mRNA|RNA|DNA|biops\w+|CT scans?|MRI|X-rays?|tests?|testing|diagnos\w+|screening|scor(e|es|ing)|classif\w+|criteria|TNM|stage [0IV1-4]+|subtypes?|serotypes?|axes|axis)\b/,
  ],
  // Comparisons.
  [
    -3,
    /\b(compared (with|to)|preferred to|whereas|unlike|in contrast|distinguish\w*|similar(ly)? to|resembl\w+)\b/i,
  ],
  // What seldom happens.
  [
    -3,
    /\b(rare|rarely|uncommon(ly)?|less common(ly)?|less frequent(ly)?|less severe|occasionally|unlikely|might be possible)\b/i,
  ],
  // Something said before.
  [-2, /\b(this|these)\b/i],
]

/** Words of a hypothesis; the reader would take what follows for a fact. */
export const SUPPOSED =
  /\b(hypothes[ie]\w+|postulat\w+|proposed (that|by)|(have|has) proposed|speculat\w+)\b/i

/** Headings of telling illnesses apart; only what they say about spreading is of use. */
export const DIAGNOSIS_HEADINGS = /^(diagnosis|classification and|echocardio|angiograph)/i

/** Openings that speak of a special case. */
export const SPECIAL =
  /^(if|when|in (cases?|people|those|patients|some)|for (those|people|patients)|although|while|since|despite|rare)\b/i

export const ANIMALS =
  /\b(dogs?|cats?|cattle|cows?|calves|mice|mouse|rats?|horses?|sheep|goats?|pigs?|swine|birds?|chickens?|poultry|livestock|fish|monkeys?|chimpanzees?|gorillas?|primates?|bats?|ferrets?|rabbits?|rodents?|animals?|herbivores|veterinary|wildlife|mammals?)\b/i
export const PEOPLE =
  /\b(humans?|people|persons?|patients?|someone|anyone|individuals?|victims?)\b/i
export const SYMBOLS = /[αβγδκ]|\b[A-Z][A-Za-z]*\d+[A-Za-z0-9]*\b|\b[A-Z]{3,}[a-z]?\b/g
export const NEGATED =
  /\b(not|never|cannot|can't|doesn't|isn't|no longer|no(?! symptoms except)|without)\b/i
export const PREVENTED = /\b(prevent(s|ed|ing)?|avoid\w*|reduc\w+ the (risk|spread|chance))\b/i

/** A sentence that opens like this needs the one before it. */
export const LEANS_ON = new RegExp(
  `^(${anyOf([
    'this|these|those(?! (who|with))|that|such|its|they|their|he|she|his|her|both|another|others?|other',
    'it(?! is (believed|thought|estimated|possible|known|likely|important|common|recommended))',
    '.{0,45}\\b(this|these)',
    'however|otherwise|therefore|thus|hence|also|too|additionally|furthermore|moreover|e\\.g|similarly',
    'likewise|conversely|instead|nevertheless|nonetheless|consequently|finally|then|further',
    'afterwards?|later|next|subsequently|here|therefore|thereby|thereafter|meanwhile',
    'there(?! (is|are|was|were|may|can))',
    'and|but|or|so|yet|unless|still|even so|even then|either|neither|over time|years later',
    'as (a result|such|this|these|it|they)|for (example|instance|this|these|that)',
    'on the other hand|if (so|not|it|they|this|these)|when (this|these|it|they)',
    'the (latter|former|other|same|remaining|rest|second|third|two|three|next)',
    'once (there|this|these|it|they|inside|in)|from (there|here|this|these|it|them)',
    'after (this|that|these|it|they)|before (this|that|these)|at this|to (this|these)',
    'in (this|these|that|such|those(?! (who|with))|both|addition|contrast|the (next|latter|same))',
    'with (this|these|it|them)|(because of|due to) (this|these)|because (it|this|they|these)',
    'during (this|these|that)|of (these|those|them)|as well as|although (it|this|they|these)',
    'while (it|this|they|these)|since (it|this|they|these)',
    'due to the|because of the',
    '(most|some|many|all|each|one|several|half|none|two|three) (of (these|those|them|which)|do|are|is|have|has|can|may)',
  ])})\\b`,
  'i',
)

/** What treatment is made of; a second sentence is worth showing when it names another. */
export const THERAPIES = {
  antimicrobials:
    /\b(antibiotics?|antiviral|antiretroviral|antiparasitic|antimalarial|antifungals?)\b/i,
  antitoxin: /\b(antitoxin|immunoglobulin|immune globulin|vaccine)\b/i,
  surgery:
    /\b(surger(?:y|ies)|surgical\w*|resection|transplant\w*|angioplasty|stent\w*|percutaneous coronary intervention)\b/i,
  chemotherapy: /\bchemotherapy\b/i,
  radiation: /\b(radiation|radiotherapy)\b/i,
  immunotherapy: /\b(immunotherapy|targeted therapy|hormon\w+ therapy)\b/i,
  fluids: /\b(rehydration|intravenous fluids?|fluid replacement)\b/i,
  breathing: /\b(oxygen|ventilation|inhalers?|bronchodilators?)\b/i,
  blood: /\b(anticoagula\w+|aspirin|thrombolysis|statins?|dialysis)\b/i,
  hormones: /\b(insulin|corticosteroids?|levodopa)\b/i,
  support: /\b(supportive|exercise|muscle relaxants?|palliative)\b/i,
}

/** Headings of treatment; the other steps look elsewhere first. */
export const TREATMENT_HEADINGS =
  /treat|management|therap|surgery|antibiotic|antiviral|medicat|palliative|supportive|intensive care/i

/** What a sentence on spreading has to speak of. */
export const SPREADERS = {
  cancer:
    /\b(cancer\w*|tumou?rs?|metasta\w+|spread\w*|carcinomas?|lymphomas?|leuk(a)?emi\w+|melanomas?|sarcomas?|malignan\w+)\b/i,
  illness: /\b(clots?|embol\w+|thromb\w+|plaques?|patholog\w+|disease)\b/i,
  infection:
    /\b(virus\w*|virions?|bacteri\w*|bacilli|infect\w*|spread\w*|parasites?|toxins?|\w*toxin|spores?|sporozoites|trypomastigotes|organisms?|pathogens?|[A-Z]\. [a-z]+|microbes?|fung\w+|worms?|larvae|eggs|langerhans cells|the disease)\b/i,
}

/** How a germ reaches the body, by the words that say so. */
export const ROUTES = {
  air: /\b(air ?borne|through the air|in the air|from the air|inhal\w+|breath(?:e|es|ed|ing)(?: \w+)? in|respiratory (?:droplets?|secretions?)|droplets?|aerosols?|cough(?:s|ed|ing)?|sneez\w+)\b/i,
  food: /\b(contaminated (?:\w+ )?(?:food|water|meat)|food or water|water or food|food and water|ingest\w*|f(?:a)?ecal[–-]oral|eat(?:en|ing)|drinking|consum\w+|undercooked|food ?borne|water ?borne)\b/i,
  bite: /\b(bites?|bitten|biting|mosquito(?:e?s)?(?:-borne)?|sand ?fl(?:y|ies)|tsetse|ticks?|fleas?|lice|louse|kissing bugs?|scratch(?:es|ed)?)\b/i,
  wound:
    /\b((?:open |puncture )?wounds?|cuts?\b(?! off)|punctures?|breaks? in the skin|broken skin|abrasions?)\b/i,
  sex: /\b(sexual(?:ly)?|sex|intercourse)\b/i,
  needle:
    /\b((?:infected|contaminated|shared|sharing|used) needles?|needles?|blood transfusions?|infected blood|injecti(?:on|ng) (?:\w+ )?drug\w*|intravenous drug\w*|syringes?)\b/i,
  contact: /\b((?:direct|close|skin|physical) contact|contact with|body fluids?|touching)\b/i,
}

/** What carries it onwards inside the body. */
export const WAYS = {
  blood:
    /\b(blood ?stream|circulat(?:ion|ory system)|(?:through|via|by|in|into|enter|enters|infects) the blood|blood ?borne|h(?:a)?ematogenous\w*|blood vessels|through blood|via blood)\b/i,
  lymph:
    /\b(lymphatics?|lymphatic (?:system|vessels?|channels?|spread)|lymphatically|lymph vessels?|lymph nodes?)\b/i,
  nerves: /\b(nerves?|axons?|neurons?|nervous tissues?)\b/i,
  everywhere:
    /\b(throughout the body|all over the body|around the body|(?:any|every|almost any) (?:part|organ)s? of the body|(?:other|distant|different) (?:parts|areas|organs|sites)\b(?! of the (?!body))(?: of the body| in the body)?|the whole body|entire body|rest of the body|elsewhere in the body|(?:multiple|many|several|various) organs)\b/i,
}

const intro = /^introduction$/i

/**
 * What makes a sentence fit a step.
 * - `where`: points by heading, in full for the nearest one, less for one above it (`above`).
 * - `says`: points for words; at least one marked `must` has to be there.
 * - `not`: words that refuse it, `minus`: words that cost points.
 * - `part`: what a named body part is worth, `way` what a named way is worth.
 * - `bare`: what a sentence without a part loses, or false when it has to name one.
 * - `least`: the points it needs, `near`: how far behind the best one another may be,
 *   `most`: the number of sentences.
 */
export const RULES = {
  entry: {
    where: [
      [intro, 5],
      [/transmission|^spread|exposure|routes|how .* spread/i, 4],
      [
        /^causes?$|infection|bacteri|virus|virolog|life ?cycle|food|wound|inhal|sexual|body fluid|viral|pathogenesis/i,
        3,
      ],
      [/patho|mechanism|acquisition/i, 2],
    ],
    says: [
      [
        /\b(is|are|be|being|usually|typically|mainly|often|commonly|primarily) (\S+ )?(spread|transmitted|acquired|contracted|caught)\b/i,
        4,
        'must',
      ],
      [
        /\b(spreads?|transmits?|transmitted|transmission|passed) (\S+ ){0,4}(by|through|via|when|from)\b/i,
        4,
        'must',
      ],
      [
        /\b(enters?|entering|gains? entry|gets? into|introduc\w+|penetrat\w+|reach(es)?) (\S+ ){0,5}(body|skin|wounds?|blood\w*|lungs?|mouth|nose|airways?|alveoli|host)\b/i,
        4,
        'must',
      ],
      [
        /\b(infected|infects?|infection) (\S+ ){0,3}(by|through|via|when|after) (\S+ ){0,3}(inhal\w+|breath\w+|eat\w+|drink\w+|ingest\w+|swallow\w+|bit\w+|contact|touch\w*|droplets?)/i,
        4,
        'must',
      ],
      [
        /\binfection (typically |usually |often |normally )?(begins?|starts?|occurs?) (when|by|through)\b/i,
        5,
        'must',
      ],
      [
        /\b(inhal(ed|ing|ation)|ingest(ed|ing|ion)|bites?|contaminated (food|water)|droplets?|airborne|is eaten)\b/i,
        2,
        'must',
      ],
      [/\b(happens?|occurs?) when\b/i, 3, 'must'],
      [/\b(mosquito(e?s)?|fleas?|ticks?|lice|kissing bugs?|sand ?fl(y|ies)|tsetse)\b/i, 1.5],
      [/\b(usually|most commonly|mainly|primarily|typically|most often|generally)\b/i, 1],
      [/\b(spreads?|transmitted|transmission) (\S+ ){0,3}only (by|through|via)\b/i, 3],
    ],
    not: /\b(not (\w+ )?(spread|transmitted|be spread|been)|cannot|transplacental|incubation|laborator\w+|hospital\w*|isolation|quarantine|masks?|condoms?|handshak\w+|toilet|vector control|insecticid\w+|nets?|repellents?|travel(l)?ers|migrat\w+|refugee|closing|closure|hygiene|risk( factors?)?|carriers? (who|that)|outbreaks?|reinfect\w*|super-?spread\w*|asymptomatic|surfaces|ventilated|mosquito's|saliva of|vaccin\w+|might be|organ donation|limited|persist|treat\w*|play a role|not clear|believed to occur only|street drugs|unborn|taken up by|chemicals?|pesticides|clothes|leather|skins?hides|smoked|of the vector|in the vector|(?<!has developed )symptoms|causing fever|replicat\w*)\b/i,
    minus: [
      [-2, /\bbelieved\b/i],
      [-4, /\bparasites?\b(?=.*\bpneumonia|.*\bToxoplasma)/i],
    ],
    part: 1,
    bare: 0,
    animals: true,
    least: 8,
    near: 6,
  },
  start: {
    where: [
      [intro, 5],
      [
        /^causes?$|patho(genesis|physiology)|^mechanisms?$|origin|thrombotic|^types?$|^(skin|lungs?|bowel)$/i,
        2,
      ],
      [/classification/i, 1],
    ],
    says: [
      [
        /\b(starts?|begins?|beginning|starting|arises?|arising|originat\w+|forms?|forming|develops?|developed|developing|occurs?|occurring) (\S+ ){0,3}(in|from|within|on|at|when|as|because)\b/i,
        5,
        'must',
      ],
      [
        /\b(is|are) (an? |any |the )?(\S+ ){0,8}(cancers?|tumou?rs?|malignanc\w+|disease|condition|neoplasms?|disorder|syndrome|inflammation|infection|blockage|growth|death|swelling|enlargement|dilation|widening|collection|collapse|tear)\b/i,
        4,
        'must',
      ],
      [
        /\b(caused by|results? from|resulting from|due to|happens? when|is when|blocks?|blocked|blockage|clots?|plaques?|buil(d|ds|t)[- ]?up|narrow\w*|ruptur\w*|decreased blood flow|accumulat\w+)\b/i,
        2,
        'must',
      ],
      [/\bcommon (sites?|sources?|locations?) (\S+ ){0,3}infection\b/i, 6, 'must'],
      [/\b(cells?|tissues?|lining|walls?|arter(y|ies)|membrane)\b/i, 1],
    ],
    not: /\b(most common types|instead|useful|screening|recommended|risk factors?|smok(ing|ers?)|cigarettes?|tobacco|alcohol|famil(y|ial)|inherited|occupational|exposed?|exposure|children|men and women|most common(ly)? (\w+ ){0,2}types? of|types of|signs?|symptoms?|treat\w*|therap\w+|surger\w+|complications?|benign|leads? to|depend\w*|hormones?|deficienc\w+|lesions proliferate|common in|relative risk|cause of most|radiation|viruses that)\b/i,
    minus: [[-4, /\b(spreads?|metasta\w+|invad\w+)\b/i]],
    part: 2,
    bare: -4,
    least: 9,
    most: 2,
    near: 5,
  },
  spread: {
    where: [
      [/metasta|spread|secondary|disseminat|life ?cycle|extrapulmonary|routes/i, 4],
      [intro, 4],
      [/^patho|mechanism|viral entry|circulation|signs|septicemic/i, 3],
      [
        /complications|virology|types|paralytic|bubonic|immune|entry|gastro|nervous|colonization/i,
        2,
      ],
    ],
    says: [
      [
        /\b(spreads?|spreading|metasta[st]i[sz]\w*|metastases|disseminat\w+|spill\w*) (\S+ ){0,7}(to|into|through|throughout|via|by|from|outside|around|beyond|along|towards?)\b/i,
        5,
        'must',
      ],
      [
        /\b(travels?|travell?ing|migrat\w+|moves?|carried|transported|circulat\w+|absorbed|taken) (\S+ ){0,6}(to|into|through|throughout|via|by|along|from)\b/i,
        4,
        'must',
      ],
      [
        /\b(sites?|places?|locations?) (\S+ ){0,3}(of|for) (\S+ )?metasta\w+|metasta\w+ (locations?|sites?)|metastases (may|can|are|occur)|(sites?|areas?|places?) (\S+ ){0,6}spread\b/i,
        5,
        'must',
      ],
      [
        /\b(reach(es|ing)?|invad(e|es|ing)|enters?|entered|gain entry to|penetrat\w+|coloni[sz]\w*|infects|crosses|crossing|grow(s|ing)? in|multipl(y|ies) in|replicat\w+ in) (\S+ ){0,5}/i,
        3,
        'must',
      ],
      [
        /\b(lymph nodes?|bones?|liver|lungs?|brain|bloodstream|blood ?stream|lymphatic|bone marrow|spleen|central nervous system)\b/i,
        1,
      ],
    ],
    not: /\b(person[- ]to[- ]person|people to people|other people|another person|between people|from (one )?person|popul\w+|communit\w+|household|outbreaks?|epidemics?|pandemic|mosquito's|feces|drinking|contaminated|surger\w+|surgical\w*|remov\w+|chemotherapy|vaccin\w+|drugs?|antibiotics?|risk|survival|prognos\w*|staged?|staging|whether|determin\w*|has not (yet )?spread|air travel|airline|rash|genital contact|pregnan\w+|unborn|white blood cells enter|likelihood|sexual(ly)?|coughs?|sneez\w+|inhal\w+|diagnos\w*|neutrophils?|granulocytes|autops\w+|designates|N[0-3]|microbiota|flora|commensal|hormone|skin-to-skin|towels|barrier homeostasis|molecules|paraneoplastic|masks?|detect\w*|scintigraphy|eruption|palsies|secondary cancer|primary cancers|in contrast to|not true|cancers? from (elsewhere|other)|as common(ly)? as|less likely|classified as|times (as|more) common|originat\w+ (elsewhere|in other)|half of)\b/i,
    minus: [
      [-2, /\b(treat\w*|therap\w+)\b/i],
      [-2, /\bcan cause\b/i],
      [-4, /\d%/],
    ],
    part: 2,
    way: 2,
    bare: 0,
    // It has to name a part or a way.
    needs: true,
    least: 9,
    near: 7,
  },
  travel: {
    where: [
      [/emboli|^patho|mechanism|^causes?$|braak|ischemic/i, 4],
      [intro, 4],
      [/signs|complications|components/i, 2],
    ],
    says: [
      [
        /\b(travels?|travell?ing|moves?|moved|carried|migrat\w+|lodg\w+|embol(us|i|ism|izes?|ised|ized)|detach\w*)\b/i,
        4,
        'must',
      ],
      [
        /\b(through the blood\w*|bloodstream|circulation|breaks? (off|loose|away)|broken off|dislodg\w+|nerve)\b/i,
        4,
      ],
    ],
    not: /\b(risk factors?|treat\w*|surger\w+|therap\w+|drugs?|air travel|flights?|catheter\w*|pain)\b/i,
    part: 2,
    bare: false,
    least: 11,
    most: 2,
    near: 5,
  },
  harm: {
    where: [
      [/^signs|symptoms|complications|dysfunction/i, 4],
      [
        /^patho|mechanism|disease|infection|human health|ischemic|bubonic|septicemic|pneumonic|tertiary|secondary|circulat|tissue death|liver|^lungs?$|^skin$|gastro|inhalation|cutaneous|motor|types/i,
        3,
      ],
      [intro, 4],
    ],
    says: [
      [
        /\b(damag\w+|destroy\w*|destruct\w+|inflam\w+|injur\w+|kill(s|ed|ing)?|dies?|dying|death of|necro\w+|scar(s|ring)?|ulcer\w*|bleed\w*|h(a)?emorrhag\w*|perforat\w+|swell\w*|swollen|enlarg\w+|block\w*|obstruct\w*|shock|failure|paraly[sz]\w*|spasms?|stiff\w*|weak(en|ens|ened|ening|ness)|pain(s|ful)?|rash\w*|lesions?|blisters?|cough\w*|diarrh(o)?ea|jaundice|yellow\w*|fluid|pus|lumps?|numb\w*|confusion|seizures?|coma|abscess\w*|shortness of breath|breathlessness|difficulty (breathing|swallowing)|tremors?|memory|loss of|inability)\b/i,
        3,
        'must',
      ],
      [/\bsymptoms?,? (\S+ ){0,6}(include|are|involve)\b/i, 1, 'must'],
      [/\b(primary|main|first|characteristic|most common|typical) symptoms?\b/i, 2],
      [
        /\b(causes?|causing|leads? to|leading to|results? in|resulting in|affects?|affecting|involves?|targets?|symptoms?,? (\S+ ){0,6}(include|are)|characteri[sz]ed by|develops?|infects?|disrupts?|limits?)\b/i,
        2,
      ],
      [/\b(usually|most commonly|typically|most often|often)\b/i, 1],
    ],
    not: /\b(treat\w* (with|of|is|are|for)|therap\w+|surger\w+|surgical\w*|vaccin\w+|side effects?|adverse|risk( factors?)?|chemotherapy|radiation|drugs?|medicat\w+|incubation|transmi\w+|pregnan\w+|newborns?|infants?|caregiv\w+|causes of|spreads? by|blue bloaters|dissection|hand washing|has been documented|clinical features|contact with|mostly based|traditionally|murine|cause of (?!death)|diagnos\w*|autops\w+|exams?|examination|procedures?|removed|removal|are broad|vary|only concerning|underlying mechanism|further illustrated|prognosis|the term|probiotics?|well-being|benefi\w+|mistaken|mistakenly|polyps|echocardiography|commonly caused by|more drastic|have been observed|comprise|during treatment|different types|healthy lungs|symptoms similar to|similar symptoms|other (conditions|diseases|causes)|same as|different from)\b/i,
    minus: [[-3, /\bantibiotics?\b/i]],
    part: 2,
    bare: -1,
    least: 9,
    near: 6,
  },
  treatment: {
    where: [
      [/^(treatments?|management|therapy|cure)$/i, 6],
      [intro, 6],
      [
        /treat|management|therap|surgery|antibiotic|antiviral|medicat|fluids|rehydrat|antitoxin|chemotherapy|radi(ation|otherapy)|after exposure|severe|standard support/i,
        4,
      ],
    ],
    says: [
      [
        /\b(is|are|be|can|may|usually|typically|often|generally) (\S+ ){0,3}(treated|treatable) (with|by|using)\b/i,
        2,
        'must',
      ],
      [/\b(effective(ly)?|successfully|needs?|required?|requires|immediately?)\b/i, 1],
      [/\bno (known |specific )*(cure|treatments?)\b/i, 5, 'must'],
      [/\bfirst treatments?\b|\bremissions? may\b/i, 3],
      [
        /\btreat(s|ed|ments?|ing) (\S+ ){0,6}(is|are|includes?|include|involves?|consists?|requires?|with|using|options|may|can|typically|usually|attempts?)\b/i,
        5,
        'must',
      ],
      [
        /\b(antibiotics?|antivirals?|antiretrovirals?|antiretroviral therapy|antitoxins?|antiparasitic\w*|antimalarial\w*|antifungal\w*|surger\w+|surgical\w*|chemotherapy|radiation therapy|radiotherapy|immunotherapy|targeted therapy|hormon\w+ therapy|rehydration|intravenous fluids?|(supplemental )?oxygen (therapy|supplement\w*)|statins?|insulin|dialysis|transplant\w*|anticoagula\w+|blood thinn\w+|aspirin|inhalers?|medications?|immunoglobulins?|immune globulin|levodopa|stents?|stented|thrombolysis|angioplasty|bronchodilators?|corticosteroids?|muscle relaxants?|mechanical ventilation|antidotes?|supportive (care|treatment|measures|in nature))\b/i,
        3,
        'must',
      ],
      [
        /\b(remov\w+|kill\w*|cures?|cured|curable|relie\w+|control\w*|improv\w*|stops?|slows?|supportive care|first[- ]line|mainstay|main|restore|recommended|prevent the disease)\b/i,
        1,
      ],
    ],
    not: /\b(resistan\w+|contraindicat\w+|side effects?|adverse|alternative medicine|herbal|homeopath\w*|(diet(ary)?|nutritional) supplements?|vitamin [CDE]|experimental|relapse|recurren\w+|ineffective|no (known )?(benefit|effect)|discontinu\w+|should be avoided|used with caution|depression|psycho\w*|financial|refus\w+|limitation|scarcity|limited in|hospice|caregiv\w+|fruit juices|not been developed|duration|the goal of|prognos\w*|delay\w*|toxicity|wastewater|bleach|vaccination|vaccinated|state-of-the-art|can be complicated|prevention (includes|and)|early prevention|preventive measure|reconstruction|margins|derma-surgeons|while waiting|highly aggressive|emerging|physiology|spasticity|for prevention|toxin levels|cooling|orthotic|dozens|specialists?|ownership|hospitali[sz]ed|vitamin a|transgender|in an effort to|risk of developing|hot flashes|further tests|pa?ediatric|not been (shown|demonstrated)|a requirement for|different role|appointments|under the age of|focused on|is easier|previously|multidisciplinary|quality of life after|is indicated|more recent|NYHA|stage IV|T4b|(might|may) look|treatment is being used|second-line|oral prophylaxis|acidosis)\b/i,
    minus: [
      [-2, /\b(some (cases|people|patients|forms)|certain|subtypes?|hairy|juvenile|also be)\b/i],
    ],
    part: 0.5,
    bare: 0,
    // What stands anywhere under "Treatment" is treatment.
    above: 0.8,
    // Here "no" and "prevent" are part of what treatment can do.
    negated: -2,
    prevented: 0,
    special: -0.5,
    least: 10,
    near: 4,
  },
  home: {
    where: [
      [intro, 5],
      [
        /habitat|composition|distribution|coloni|locations?|nasal|^skin|oral|gut|conjunctiva|human|ecology|occurrence|acquisition|biology|role|carriage|relative numbers|bacteria$|health/i,
        3,
      ],
    ],
    says: [
      [
        /\b(found|lives?|living|inhabit\w*|resides?|coloni[sz]\w*|present|habitat|constitute|component|member|part of (the|a|an) (normal|human|typical|healthy)|make up|dominate\w*|harbou?r\w*|common(est)? bacteria) (\S+ ){0,7}(in|on|the|within|of|by)\b/i,
        5,
        'must',
      ],
      [/\b(flora|microbiota|microbiome|bacteria|microorganisms|microbes)\b/i, 1],
    ],
    not: /\b(foods?|yogh?urt|cheese|soil|sewage|plants?|water|supplements?|milk|products?|antibiotics?|treat\w*|cancer|hospital\w*|infections?|diseases?|contributes|damage|inflammation|virulence|suggest\w*|specimens|resistant)\b/i,
    animals: true,
    part: 2,
    bare: false,
    least: 10,
    most: 2,
    near: 6,
  },
  help: {
    where: [
      [intro, 4],
      [
        /role|function|benefi|probiotic|health|interaction|digest|immun|vitamin|metabol|vaginal|gut|commensal|bacteria|reinforcement/i,
        4,
      ],
    ],
    says: [
      [
        /\b(benefi(t|ts|cial)|protect(s|ing|ion|ive)?|commensal\w*|mutualis\w+|symbio\w+|harmless|helps?|helping|aids?|aiding|important role|contributes?)\b/i,
        4,
        'must',
      ],
      [
        /\b(produc\w+ (\S+ ){0,4}(vitamins?|acids?|hydrogen peroxide|butyrate)|synthesi[sz]\w+ (\S+ ){0,3}vitamins?|vitamin [BK]\w*|prevent\w* (\S+ ){0,5}(coloni[sz]\w*|growth|pathogen\w*|infections?)|digest(s|ing|ion)?|ferment\w*|breaks? down|breaking down|inhibit\w* (\S+ ){0,4}(growth|pathogen\w*))\b/i,
        4,
        'must',
      ],
      [/\b(human|host|body|gut|intestin\w+|skin|vagin\w+|people)\b/i, 1],
    ],
    not: /\b(food industry|cheese|yogh?urt|silage|dairy|wine|beer|biotechnolog\w*|recombinant|probiotic (products?|supplements?)|treat\w*|cancer|infant formula|pesticid\w*|vaccines?|increased levels|disorders?|disease|leaky|reduced|ethanol|ulcers?|opportunistic|mother's milk|infection|uncertain|efficacy|irritable)\b/i,
    prevented: 0,
    part: 1,
    bare: 0,
    least: 9,
    most: 2,
    near: 5,
    // A second benefit is worth telling even when it names no other part.
    repeats: true,
  },
}
