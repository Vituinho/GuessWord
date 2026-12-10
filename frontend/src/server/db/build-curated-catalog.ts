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
  friend: { definition_pt: "Pessoa que você conhece bem e de quem gosta." },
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
  dilemma: { example: "Choosing between two job offers was a pleasant dilemma." },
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
};

function pronunciation(word: string, us: string, uk: string): LexicalContent {
  return { phonetic_us: us, phonetic_uk: uk, sources: ["phonetic_us", "phonetic_uk"].map(field => ({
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
};

// Cambridge lists these exact noun senses as A1, consistent with the concrete activities taught.
const lowerToA1 = new Set(["dinner", "pencil"]);

const candidate: CuratedRecord[] = original.map(row => {
  const translation = translations.get(row.word);
  const moved = lowerToA1.has(row.word);
  const content = moved ? { sources: [{
    field: "level", source: "Cambridge Dictionary", url: `https://dictionary.cambridge.org/dictionary/english/${row.word}`, rights: "reference-only" as const, accessed: "2026-12-10",
  }] } : lexical[row.word];
  const review = { cefr: moved ? "corroborated-reclassification" as const : "retained-needs-confirmation" as const };
  return translation ? {
    ...row, ...corrections[row.word], level: moved ? "A1" : row.level, example_translation: translation,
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
