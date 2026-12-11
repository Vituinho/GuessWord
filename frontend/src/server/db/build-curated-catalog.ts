import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import original from "@/lib/vocabulary-data.json";
import { assertCuratedCatalog, type CuratedRecord, type LexicalContent } from "@/domain/vocabulary/curation";

const translations = new Map<string, string>();
for (const level of ["a1", "a2", "b1", "b2", "c1", "c2"]) {
  const batch = readFileSync(new URL(`../../lib/vocabulary-${level}-translations.tsv`, import.meta.url), "utf8").trim().split(/\r?\n/);
  for (const line of batch) {
    const [word, translation, extra] = line.split("\t");
    if (!translation?.trim() || extra || translations.has(word) || !original.some(row => row.word === word && row.level.toLowerCase() === level)) {
      throw new Error(`Invalid translation input: ${word}`);
    }
    translations.set(word, translation);
  }
}

const corrections: Record<string, Partial<Pick<CuratedRecord, "definition" | "definition_pt" | "example" | "part_of_speech">>> = {
  mother: { definition: "A woman who has a child.", definition_pt: "Mãe; mulher que tem um filho ou uma filha." },
  morning: { definition_pt: "A primeira parte do dia, antes do meio-dia." },
  city: { definition_pt: "Um centro urbano onde muitas pessoas vivem e trabalham." },
  family: { definition_pt: "Um grupo de pessoas ligadas por parentesco." },
  friend: { definition_pt: "Amigo ou amiga; pessoa que você conhece bem e de quem gosta." },
  happy: { definition_pt: "Feliz; contente ou satisfeito." },
  eye: { definition: "The part of your body that you use to see.", definition_pt: "Olho; parte do corpo usada para enxergar.", example: "She has something in her eye." },
  blue: { part_of_speech: "adjective", definition: "Having the color of a clear sky.", definition_pt: "Azul; da cor de um céu limpo." },
  red: { part_of_speech: "adjective", definition: "Having the color of blood or a ripe tomato.", definition_pt: "Vermelho; da cor de um tomate maduro." },
  white: { part_of_speech: "adjective", definition: "Having the color of fresh snow.", definition_pt: "Branco; da cor da neve fresca." },
  careful: { definition: "Making sure to avoid mistakes or danger.", definition_pt: "Cuidadoso; atento para evitar erros ou perigos." },
  favorite: { definition_pt: "Favorito; aquele de que se gosta mais." },
  beach: { definition: "An area of sand or small stones next to the sea, a lake, or a river.", definition_pt: "Praia; faixa de areia ou pedras à beira do mar, de um lago ou de um rio." },
  glass: { definition: "A drinking container, usually made of glass.", definition_pt: "Copo; recipiente usado para beber." },
  light: { definition: "What lets you see things, from the sun, a lamp, or other sources.", definition_pt: "Luz; aquilo que permite enxergar as coisas." },
  sleep: { part_of_speech: "noun", definition: "The natural state of rest when you are asleep.", definition_pt: "Sono; estado natural de descanso enquanto se dorme." },
  early: { part_of_speech: "adverb", definition_pt: "Cedo; antes da hora habitual ou esperada." },
  green: { definition: "Having the color of grass or many leaves.", definition_pt: "Verde; da cor da grama ou de muitas folhas." },
  snow: { definition: "Soft white flakes of ice that fall from clouds in cold weather.", definition_pt: "Neve; flocos de gelo que caem das nuvens quando faz frio." },
  enough: { part_of_speech: "determiner", definition_pt: "Suficiente; em quantidade adequada." },
  reliable: { definition_pt: "Confiável; em que se pode confiar." },
  active: { definition: "Moving around and doing things that use energy.", definition_pt: "Ativo; que se movimenta e realiza atividades que exigem energia." },
  choice: { example: "You have a choice between coffee and tea." },
  future: { example: "No one can predict the future exactly." },
  growth: { definition: "An increase in size, amount, or importance.", definition_pt: "Crescimento; aumento de tamanho, quantidade ou importância.", example: "The company reported strong growth in sales." },
  desert: { definition: "A large area of land with very little rain.", definition_pt: "Deserto; região extensa em que chove muito pouco." },
  acquire: { definition: "To gain or obtain something, such as knowledge or a skill.", definition_pt: "Adquirir ou obter algo, como conhecimento ou uma habilidade." },
  context: { definition: "The information or circumstances that help explain something.", definition_pt: "Contexto; informações ou circunstâncias que ajudam a explicar algo." },
  density: { definition: "The amount of something in a given space or area.", definition_pt: "Densidade; quantidade de algo em determinado espaço ou área." },
  digital: { definition: "Using or connected with computers and electronic technology.", definition_pt: "Digital; que usa computadores e tecnologia eletrônica ou está relacionado a eles." },
  dilemma: { example: "Choosing between two equally good job offers was a dilemma." },
  faculty: { example: "He retained his faculty for reasoning well into old age." },
  conduct: { example: "We need to conduct a thorough survey." },
  current: { example: "What is your current home address?" },
  transform: { example: "Practice can transform bad habits." },
  amateur: { example: "The play was performed by a group of talented amateurs." },
  approval: { definition: "Official permission or agreement.", definition_pt: "Aprovação; autorização ou concordância oficial." },
  ceramic: { part_of_speech: "adjective", definition: "Made from clay that has been hardened by heat.", definition_pt: "De cerâmica; feito de argila endurecida pelo calor." },
  cavity: { definition: "A hole in a tooth caused by decay.", definition_pt: "Cavidade no dente provocada por cárie." },
  chronic: { example: "He suffers from chronic back pain." },
  concede: { definition: "To admit that you have lost a contest or election.", definition_pt: "Admitir que perdeu uma disputa ou eleição.", example: "The candidate refused to concede after the close election." },
  concrete: { definition: "Specific and supported by facts.", definition_pt: "Concreto; específico e respaldado por fatos." },
  conserve: { definition: "To use a resource carefully so that it is not wasted.", definition_pt: "Economizar um recurso, usando-o com cuidado para evitar desperdício." },
  consist: { example: "A diet like this consists of vegetables and grains." },
  alias: { definition: "An assumed name used instead of a person's real name.", definition_pt: "Nome falso ou alternativo usado no lugar do nome real." },
  artisan: { definition: "A person skilled at making things by hand.", definition_pt: "Artesão; pessoa habilidosa na fabricação manual de objetos." },
  asthma: { example: "Cold weather can trigger an asthma attack." },
  azure: { example: "The warm ocean water was a brilliant azure blue." },
  barren: { definition: "Unable to support much plant life.", definition_pt: "Estéril ou árido; com pouca ou nenhuma vegetação." },
  compact: { definition: "Small and arranged to take up little space.", definition_pt: "Compacto; pequeno e organizado para ocupar pouco espaço." },
  bread: { definition_pt: "Pão; alimento assado feito de farinha e água." },
};

function pronunciation(word: string, us: string, uk: string): LexicalContent {
  return { phonetic_us: us, phonetic_uk: uk, sources: (["phonetic_us", "phonetic_uk"] as const).map(field => ({
    field, source: "Cambridge Dictionary", url: `https://dictionary.cambridge.org/dictionary/english/${word}`, rights: "reference-only", accessed: "2026-12-10",
  })) };
}
const lexical: Record<string, LexicalContent> = {
  apple: { ...pronunciation("apple", "/ˈæp.əl/", "/ˈæp.əl/"), collocations: ["slice an apple", "apple juice"] },
  book: { ...pronunciation("book", "/bʊk/", "/bʊk/"), collocations: ["open a book", "read a book", "borrow a book"] },
  city: { ...pronunciation("city", "/ˈsɪt̬.i/", "/ˈsɪt.i/"), collocations: ["busy city", "city center"] },
  happy: { synonyms: ["glad", "pleased"], antonyms: ["sad", "unhappy"], collocations: ["feel happy", "happy to help"] },
  busy: { antonyms: ["free"], collocations: ["busy at work", "too busy to talk"] },
  cold: { antonyms: ["hot", "warm"], collocations: ["cold water", "too cold to swim"] },
  easy: { synonyms: ["simple"], antonyms: ["difficult", "hard"], collocations: ["easy to follow", "easy to find"] },
  kind: { synonyms: ["considerate"], antonyms: ["unkind"], collocations: ["kind to strangers", "a kind person"] },
  borrow: { ...pronunciation("borrow", "/ˈbɑːr.oʊ/", "/ˈbɒr.əʊ/"), collocations: ["borrow money", "borrow from a friend"] },
  achieve: { ...pronunciation("achieve", "/əˈtʃiːv/", "/əˈtʃiːv/"), collocations: ["achieve a goal", "achieve success"] },
  accomplish: { ...pronunciation("accomplish", "/əˈkɑːm.plɪʃ/", "/əˈkʌm.plɪʃ/"), collocations: ["accomplish a task", "accomplish a great deal"] },
  ambiguous: { ...pronunciation("ambiguous", "/æmˈbɪɡ.ju.əs/", "/æmˈbɪɡ.ju.əs/"), antonyms: ["unambiguous"], collocations: ["ambiguous wording", "an ambiguous statement"] },
  careful: { antonyms: ["careless"], collocations: ["be careful with", "be careful when crossing"] },
  improve: { antonyms: ["worsen"], collocations: ["improve your English", "improve gradually"] },
  mistake: { synonyms: ["error"], collocations: ["make a mistake", "correct a mistake"] },
  quiet: { antonyms: ["noisy"], collocations: ["a quiet place", "keep quiet"] },
  repair: { synonyms: ["fix"], collocations: ["repair a bike", "repair the roof"] },
  cheap: { synonyms: ["inexpensive"], antonyms: ["expensive"], collocations: ["cheap tickets", "relatively cheap"] },
  reliable: { synonyms: ["dependable"], antonyms: ["unreliable"], collocations: ["reliable information", "a reliable source"] },
  decision: { synonyms: ["choice"], collocations: ["make a decision", "reach a decision"] },
  concern: { synonyms: ["worry"], collocations: ["raise a concern", "main concern"] },
  evidence: { collocations: ["supporting evidence", "gather evidence"] },
  negotiate: { collocations: ["negotiate a price", "negotiate an agreement"] },
  consequence: { synonyms: ["outcome", "result"], collocations: ["serious consequences", "an unexpected consequence"] },
  concise: { synonyms: ["succinct"], antonyms: ["wordy"], collocations: ["a concise summary", "clear and concise"] },
  scrutiny: { collocations: ["come under scrutiny", "close scrutiny"] },
  discrepancy: { collocations: ["identify a discrepancy", "a discrepancy in the figures"] },
  ephemeral: { ...pronunciation("ephemeral", "/ɪˈfem.ɚ.əl/", "/ɪˈfem.ər.əl/"), synonyms: ["short-lived", "fleeting"], antonyms: ["lasting"], collocations: ["ephemeral beauty", "ephemeral popularity"] },
  exacerbate: { synonyms: ["worsen", "aggravate"], antonyms: ["alleviate", "mitigate"], collocations: ["exacerbate a problem", "exacerbate tensions"] },
  tacit: { synonyms: ["implicit", "unspoken"], antonyms: ["explicit"], collocations: ["tacit approval", "tacit agreement"] },
  paucity: { synonyms: ["scarcity"], antonyms: ["abundance"], collocations: ["a paucity of evidence", "a paucity of data"] },
  breakfast: { collocations: ["have breakfast", "skip breakfast"] },
  bread: { collocations: ["a loaf of bread", "a slice of bread"] },
  hungry: { antonyms: ["full"], collocations: ["feel hungry", "go hungry"] },
  family: { collocations: ["immediate family", "family reunion"] },
  water: { collocations: ["drinking water", "tap water"] },
  dilemma: { collocations: ["face a dilemma", "a moral dilemma"] },
  conserve: { synonyms: ["save"], antonyms: ["waste"], collocations: ["conserve water", "conserve energy"] },
};

const regionalIpa = new Map<string, LexicalContent>();
const ipaPath = new URL("../../lib/vocabulary-ipa.tsv", import.meta.url);
for (const line of readFileSync(ipaPath, "utf8").trim().split(/\r?\n/)) {
  const [word, american, british, extra] = line.split("\t");
  if (!american || !british || extra || regionalIpa.has(word) || lexical[word]?.phonetic_us ||
    !original.some(row => row.word === word)) throw new Error(`Invalid IPA input: ${word}`);
  const [us, ...usVariants] = american.split(" ");
  const [uk, ...ukVariants] = british.split(" ");
  regionalIpa.set(word, {
    phonetic_us: us, phonetic_uk: uk,
    ...(usVariants.length ? { phonetic_us_variants: usVariants } : {}),
    ...(ukVariants.length ? { phonetic_uk_variants: ukVariants } : {}),
    sources: [
      {
        field: "phonetic_us", source: "ipa-dict en_US", rights: "MIT", region: "General American",
        verification: usVariants.length ? "variant-reviewed" : "dictionary-match", accessed: "2026-12-11",
        url: "https://github.com/open-dict-data/ipa-dict/blob/972cd67dd5f96bc5660e28070cde26e3928abcd7/data/en_US.txt",
      },
      {
        field: "phonetic_uk", source: "Britfone 3.0.1", rights: "MIT", region: "Standard Southern British",
        verification: ukVariants.length ? "variant-reviewed" : "dictionary-match", accessed: "2026-12-11",
        url: "https://github.com/JoseLlarena/Britfone/blob/1062be14adc96c358f2087ac5449d72130c7a6f4/britfone.main.3.0.1.csv",
      },
    ],
  });
}

// Store only sense-level decisions with evidence. The Oxford screening is kept in the audit report.
const cefrEvidence: Record<string, { level: string; sense: string; reason: string; cambridge: string; oxford: string }> = {
  dinner: { level: "A1", sense: "Refeição principal, tomada à noite", reason: "Rotina diária e convites simples para uma refeição.", cambridge: "/dictionary/english/dinner", oxford: "dinner" },
  pencil: { level: "A1", sense: "Instrumento para escrever ou desenhar", reason: "Objeto concreto da sala de aula.", cambridge: "/dictionary/english/pencil", oxford: "pencil_1" },
  apple: { level: "A1", sense: "Maçã, a fruta", reason: "Alimentação, lanches e preferências em interações básicas.", cambridge: "/us/dictionary/learner-english/apple", oxford: "apple" },
  bread: { level: "A1", sense: "Pão, alimento feito de farinha e água", reason: "Alimento cotidiano e compras em situações básicas.", cambridge: "/dictionary/english/bread", oxford: "bread" },
  breakfast: { level: "A1", sense: "Primeira refeição do dia", reason: "Rotina diária e horários em situações básicas.", cambridge: "/dictionary/english/breakfast?q=to%2Bbreakfast", oxford: "breakfast_1" },
  hungry: { level: "A1", sense: "Com fome", reason: "Expressa uma necessidade imediata em interações básicas.", cambridge: "/dictionary/learner-english/hungry", oxford: "hungry" },
  dessert: { level: "A2", sense: "Prato doce servido ao fim da refeição", reason: "Vocabulário concreto para fazer pedidos no restaurante.", cambridge: "/us/dictionary/english/dessert", oxford: "dessert" },
};

const candidate: CuratedRecord[] = original.map(row => {
  const translation = translations.get(row.word);
  const decision = cefrEvidence[row.word];
  const recorded = lexical[row.word];
  const pronunciation = regionalIpa.get(row.word);
  const sources = [...(recorded?.sources ?? []), ...(pronunciation?.sources ?? [])];
  if (decision) sources.push(
    { field: "level", source: "Cambridge Dictionary", url: `https://dictionary.cambridge.org${decision.cambridge}`, rights: "reference-only", accessed: "2026-12-11" },
    { field: "level", source: "Oxford Learner’s Dictionaries", url: `https://www.oxfordlearnersdictionaries.com/definition/english/${decision.oxford}`, rights: "reference-only", accessed: "2026-12-11" },
  );
  const content = recorded || pronunciation || decision ? { ...recorded, ...pronunciation, ...(sources.length ? { sources } : {}) } : undefined;
  const review = {
    cefr: !decision ? "retained-needs-confirmation" as const : decision.level === row.level ?
      "confirmed-retention" as const : "corroborated-reclassification" as const,
    ...(decision ? { cefrAssessment: { sense: decision.sense, reason: decision.reason, confidence: "high" as const } } : {}),
  };
  return translation ? {
    ...row, ...corrections[row.word], level: decision?.level ?? row.level, example_translation: translation,
    ...(content ? { lexical: content } : {}),
    review: { ...review, status: "reviewed", confidence: "medium" },
  } : { ...row, review: { ...review, status: "pending", confidence: "unverified" } };
});
assertCuratedCatalog(original, candidate);
const output = fileURLToPath(new URL("../../lib/vocabulary-data-v2.json", import.meta.url));
const generated = JSON.stringify(candidate, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(output, "utf8").replace(/\r\n/g, "\n") !== generated) throw new Error("Curated catalog is out of date.");
} else {
  writeFileSync(output, generated);
}
console.info(JSON.stringify({ total: original.length, reviewed: translations.size, pending: original.length - translations.size }));
