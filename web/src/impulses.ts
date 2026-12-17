// The garden's impulses: short sentences and questions of its own, and lines from Goethe, set like a
// quote in a magazine. Each text keeps its line breaks ("|") and the edge each line stands on (">"),
// both chosen by sense, never by width: what belongs together stays on one edge, the turn jumps.
// German is the original; every language carries its own setting of the breaks, by its own sense
// (Japanese in short units, broken after a particle, without spaces). The garden speaks "du": tu, tú, tu;
// Japanese stays plain and polite, mostly without address. A read by native speakers is still open.
import type { Lang } from "./i18n.ts"

export type Every = "day" | "hour" | "task"
export const EVERY: Every[] = ["day", "hour", "task"]

/** One text in every language. */
export type Texts = Record<Lang, string>

/** by: where a quote comes from, in every language; none for the garden's own words. */
export type Impulse = { id: string; text: Texts; by?: Texts }

/** French sets a narrow no-break space before ? ! : ; written here as a plain space for reading. */
const french = (t: Texts): Texts => ({ ...t, fr: t.fr.replace(/ ([?!:;])/g, " $1") })

const own = (id: string, text: Texts): Impulse => ({ id, text: french(text) })

/** work: the title in each language, as it stands after "Goethe, " (Japanese: after ゲーテ, in 『』). */
const goethe = (id: string, text: Texts, work: Texts): Impulse => ({
  id,
  text: french(text),
  by: {
    de: `Goethe, ${work.de}`, en: `Goethe, ${work.en}`, fr: `Goethe, ${work.fr}`.replace(/« /g, "« ").replace(/ »/g, " »"),
    es: `Goethe, ${work.es}`, it: `Goethe, ${work.it}`, ja: `ゲーテ${work.ja}`,
  },
})

// Works, in each language. Titles of Porchat's French where his lines are quoted.
const FAUST: Texts = { de: "Faust I", en: "Faust I", fr: "Faust I", es: "Fausto I", it: "Faust I", ja: "『ファウスト』第一部" }
const ERINNERUNG: Texts = { de: "Erinnerung", en: "Remembrance", fr: "Avertissement", es: "Advertencia", it: "Ammonimento", ja: "『戒め』" }
const HOFFNUNG: Texts = { de: "Hoffnung", en: "Hope", fr: "Espérance", es: "Esperanza", it: "Speranza", ja: "『希望』" }
const GEFUNDEN: Texts = { de: "Gefunden", en: "Found", fr: "Trouvée", es: "Hallazgo", it: "Trovato", ja: "『見つけた』" }
const DIVAN: Texts = { de: "West-östlicher Divan", en: "West-Eastern Divan", fr: "Divan oriental-occidental", es: "Diván de Oriente y Occidente", it: "Divano occidentale-orientale", ja: "『西東詩集』" }
const SPRICHWOERTLICH: Texts = { de: "aus »Sprichwörtlich«", en: "from “Proverbial”", fr: "extrait de « Proverbial »", es: "de «Proverbial»", it: "da «Proverbiale»", ja: "『格言風に』より" }
const GOTT: Texts = { de: "Gott, Gemüt und Welt", en: "God, Heart and World", fr: "Dieu, âme et monde", es: "Dios, ánimo y mundo", it: "Dio, animo e mondo", ja: "『神と心情と世界』" }
const MUT: Texts = { de: "Mut", en: "Courage", fr: "Courage", es: "Valor", it: "Coraggio", ja: "『勇気』" }

export const OWN: Impulse[] = [
  // Schwung
  own("n01", { de: "Heute habe ich|wieder die Chance|>zu wachsen.", en: "Today I have|another chance|>to grow.", fr: "Aujourd’hui,|j’ai de nouveau|>l’occasion de grandir.", es: "Hoy tengo|otra vez la ocasión|>de crecer.", it: "Oggi ho|di nuovo l’occasione|>di crescere.", ja: "今日もまた|成長する|>チャンスがある。" }),
  own("n02", { de: "Verändere dich|>und du veränderst|>die Welt|>um dich herum.", en: "Change yourself|>and you change|>the world|>around you.", fr: "Change-toi|>et tu changes|>le monde|>autour de toi.", es: "Cambia tú|>y cambias|>el mundo|>a tu alrededor.", it: "Se cambi tu,|>cambia anche|>il mondo|>intorno a te.", ja: "自分が変われば|>まわりの世界も|>変わる。" }),
  own("n03", { de: "Ich fange|>einfach an.|Der Rest|>kommt unterwegs.", en: "I just|>begin.|The rest|>will follow.", fr: "Je commence,|>tout simplement.|Le reste|>viendra en chemin.", es: "Simplemente|>empiezo.|Lo demás|>ya vendrá.", it: "Semplicemente|>comincio.|Il resto|>viene strada facendo.", ja: "まずは|>始めてみる。|あとは|>歩きながら。" }),
  own("n04", { de: "Heute darf es|>leicht gehen.", en: "Today|>can be easy.", fr: "Aujourd’hui,|>tout peut être léger.", es: "Hoy todo|>puede ser sencillo.", it: "Oggi tutto|>può essere leggero.", ja: "今日は|>軽やかでいい。" }),
  own("n05", { de: "Ein guter Tag|beginnt|>mit einer Sache.", en: "A good day|starts|>with one thing.", fr: "Une bonne journée|commence|>par une chose.", es: "Un buen día|empieza|>con una cosa.", it: "Una buona giornata|comincia|>da una cosa.", ja: "いい一日は|>ひとつのことから|>始まる。" }),
  own("n06", { de: "Jeder Baum hier|hat|>klein angefangen.", en: "Every tree here|started|>small.", fr: "Chaque arbre ici|a commencé|>tout petit.", es: "Cada árbol aquí|empezó|>siendo pequeño.", it: "Ogni albero qui|è nato|>piccolo.", ja: "ここの木はみな|>小さく|>始まった。" }),
  own("n07", { de: "Ich schaffe mehr,|>als ich|>gerade denke.", en: "I can do more|>than I think|>right now.", fr: "Je suis capable|>de plus|>que je ne le crois.", es: "Puedo más|>de lo que ahora|>creo.", it: "Posso fare di più|>di quanto|>ora creda.", ja: "思っているより|>ずっと|>できる。" }),
  own("n08", { de: "Kleine Schritte|>tragen weit.", en: "Small steps|>go a long way.", fr: "Les petits pas|>mènent loin.", es: "Los pasos pequeños|>llevan lejos.", it: "I piccoli passi|>portano lontano.", ja: "小さな一歩が|>遠くへ連れていく。" }),
  own("n09", { de: "Heute ist|ein guter Tag|>für einen Anfang.", en: "Today is|a good day|>for a beginning.", fr: "Aujourd’hui,|c’est un bon jour|>pour commencer.", es: "Hoy es|un buen día|>para empezar.", it: "Oggi è|un buon giorno|>per cominciare.", ja: "今日は|>始めるのに|>いい日。" }),
  // Freude
  own("n11", { de: "Was macht mir|>heute Freude?", en: "What brings me|>joy today?", fr: "Qu’est-ce qui|>me fait plaisir|>aujourd’hui ?", es: "¿Qué me da|>alegría hoy?", it: "Cosa mi dà|>gioia oggi?", ja: "今日は何が|>うれしいだろう。" }),
  own("n14", { de: "Worauf|>freue ich mich heute?", en: "What am I|>looking forward|>to today?", fr: "Qu’est-ce qui|>m’attend de beau|>aujourd’hui ?", es: "¿Qué me hace|>ilusión hoy?", it: "Cosa aspetto|>con gioia oggi?", ja: "今日、楽しみなことは|>何だろう。" }),
  own("n15", { de: "Heute wird|>etwas gelingen.", en: "Today|>something|>will go well.", fr: "Aujourd’hui,|>quelque chose|>va bien marcher.", es: "Hoy algo|>saldrá bien.", it: "Oggi qualcosa|>riuscirà.", ja: "今日は|>何かがうまくいく。" }),
  own("n17", { de: "Jede|erledigte Aufgabe|>ist ein kleiner Sieg.", en: "Every task done|>is a small win.", fr: "Chaque tâche accomplie|>est une petite|>victoire.", es: "Cada tarea hecha|>es una pequeña|>victoria.", it: "Ogni compito svolto|>è una piccola|>vittoria.", ja: "やり終えた仕事は|>ひとつひとつが|>小さな勝利。" }),
  own("n18", { de: "Heute pflanze ich|>etwas Gutes.", en: "Today I plant|>something good.", fr: "Aujourd’hui, je plante|>quelque chose de bon.", es: "Hoy planto|>algo bueno.", it: "Oggi pianto|>qualcosa di buono.", ja: "今日は|>いいものを植える。" }),
  // Zutrauen
  own("n19", { de: "Ich bin|>auf einem guten Weg.", en: "I am|>on a good path.", fr: "Je suis|>sur la bonne voie.", es: "Voy|>por buen camino.", it: "Sono|>sulla buona strada.", ja: "わたしは|>いい道を歩いている。" }),
  own("n20", { de: "Gut|ist oft schon|>gut genug.", en: "Good|is often|>good enough.", fr: "Bien,|c’est souvent|>déjà assez bien.", es: "Bien|suele ser ya|>bastante bien.", it: "Bene|spesso è già|>abbastanza.", ja: "よくできたら|たいてい|>それで十分。" }),
  own("n21", { de: "Ich wachse|>mit jeder Aufgabe.", en: "I grow|>with every task.", fr: "Je grandis|>avec chaque tâche.", es: "Crezco|>con cada tarea.", it: "Cresco|>con ogni compito.", ja: "ひとつ終えるたび|>わたしは育つ。" }),
  own("n22", { de: "Was ich|heute tue,|>zählt.", en: "What I do|today|>counts.", fr: "Ce que|je fais aujourd’hui|>compte.", es: "Lo que|hago hoy|>cuenta.", it: "Quello che|faccio oggi|>conta.", ja: "今日|わたしがすることには|>意味がある。" }),
  own("n23", { de: "Ich traue mir heute|>etwas zu.", en: "Today|I back myself|>a little more.", fr: "Aujourd’hui,|>j’ose un peu plus.", es: "Hoy confío|>un poco más en mí.", it: "Oggi|>oso un po’ di più.", ja: "今日は|>少し思い切ってみる。" }),
  own("n24", { de: "Mut wächst|>beim Machen.", en: "Courage grows|>by doing.", fr: "Le courage grandit|>en agissant.", es: "El valor crece|>haciendo.", it: "Il coraggio cresce|>facendo.", ja: "勇気は|>やりながら育つ。" }),
  own("n25", { de: "Ich habe schon|>ganz anderes|>geschafft.", en: "I have managed|>much bigger|>things.", fr: "J’ai déjà|>réussi|>bien plus difficile.", es: "Ya he logrado|>cosas|>mucho más difíciles.", it: "Ho già|>superato|>ben altro.", ja: "これまでに|>もっと大変なことも|>やってきた。" }),
  own("n26", { de: "Auch Umwege|>führen ans Ziel.", en: "Detours|>get you there too.", fr: "Les détours aussi|>mènent au but.", es: "También los rodeos|>llevan a la meta.", it: "Anche le deviazioni|>portano alla meta.", ja: "回り道も|>ゴールに通じている。" }),
  own("n27", { de: "Mein Garten|wächst|>und ich|>mit ihm.", en: "My garden|grows|>and so|>do I.", fr: "Mon jardin|grandit|>et moi|>avec lui.", es: "Mi jardín|crece|>y yo|>con él.", it: "Il mio giardino|cresce|>e io|>con lui.", ja: "庭が育つ。|>わたしも|>いっしょに。" }),
  // Leichtigkeit
  own("n28", { de: "Eine Sache|>nach der anderen.", en: "One thing|>at a time.", fr: "Une chose|>après l’autre.", es: "Una cosa|>tras otra.", it: "Una cosa|>alla volta.", ja: "ひとつずつ、|>順番に。" }),
  own("n30", { de: "Langsam|>ist auch|>ein Tempo.", en: "Slow|>is a pace|>too.", fr: "Lentement,|>c’est aussi|>un rythme.", es: "Despacio|>también|>es un ritmo.", it: "Lento|>è anche|>un ritmo.", ja: "ゆっくりも|>ひとつの|>ペース。" }),
  own("n31", { de: "Ich atme durch|>und mache weiter.", en: "I take a breath|>and carry on.", fr: "Je respire|>et je continue.", es: "Respiro hondo|>y sigo.", it: "Respiro|>e vado avanti.", ja: "ひと息ついて、|>また進む。" }),
  own("n32", { de: "Pausen|>gehören|>zum Weg.", en: "Pauses|>belong|>to the path.", fr: "Les pauses|>font partie|>du chemin.", es: "Las pausas|>son parte|>del camino.", it: "Le pause|>fanno parte|>del cammino.", ja: "休むことも|>道のうち。" }),
  own("n33", { de: "Heute reicht,|>was ich schaffe.", en: "Today,|what I manage|>is enough.", fr: "Aujourd’hui,|ce que je fais|>suffit.", es: "Hoy basta|>con lo que logre.", it: "Oggi basta|>ciò che riesco|>a fare.", ja: "今日は|>できた分で|>十分。" }),
  own("n34", { de: "Mit ruhigem Kopf|>finde ich|>den Weg.", en: "With a calm mind|>I find|>the way.", fr: "L’esprit tranquille,|>je trouve|>le chemin.", es: "Con la mente en calma|>encuentro|>el camino.", it: "Con la mente calma|>trovo|>la strada.", ja: "落ち着いていれば|>道は|>見つかる。" }),
  own("n36", { de: "Was heute|>nicht fertig wird,|hat morgen|>seinen Platz.", en: "What isn’t|>finished today|has its place|>tomorrow.", fr: "Ce qui n’est pas|>fini aujourd’hui|aura sa place|>demain.", es: "Lo que hoy|>no se termina|mañana|>tendrá su lugar.", it: "Ciò che oggi|>non si finisce|domani|>avrà il suo posto.", ja: "今日|>終わらなかったことにも|明日には|>居場所がある。" }),
  // Neugier und Dank
  own("n37", { de: "Was möchte ich heute|>ausprobieren?", en: "What would I like|>to try today?", fr: "Qu’ai-je envie|>d’essayer|>aujourd’hui ?", es: "¿Qué me apetece|>probar hoy?", it: "Cosa mi va|>di provare oggi?", ja: "今日は何を|>試してみようか。" }),
  own("n38", { de: "Heute lerne ich|>etwas Neues.", en: "Today I learn|>something new.", fr: "Aujourd’hui,|j’apprends|>quelque chose|>de nouveau.", es: "Hoy aprendo|>algo nuevo.", it: "Oggi imparo|>qualcosa di nuovo.", ja: "今日は|>何か新しいことを|>学ぶ。" }),
  own("n40", { de: "Wem kann ich heute|>eine Freude machen?", en: "Whom could I give|>a little joy today?", fr: "À qui puis-je|>faire plaisir|>aujourd’hui ?", es: "¿A quién puedo|>alegrar hoy?", it: "A chi posso|>fare piacere oggi?", ja: "今日は誰を|>喜ばせようか。" }),
  own("n42", { de: "Wofür bin ich heute|>dankbar?", en: "What am I|>grateful for today?", fr: "Qu’est-ce qui|>mérite un merci|>aujourd’hui ?", es: "¿Qué agradezco|>hoy?", it: "Per cosa|>dico grazie oggi?", ja: "今日、|ありがたいことは|>何だろう。" }),
  own("n43", { de: "Was ist heute|>schon gelungen?", en: "What has|gone well|>today already?", fr: "Qu’est-ce qui|>s’est déjà bien passé|>aujourd’hui ?", es: "¿Qué me ha salido|>bien hoy?", it: "Che cosa|>è già andato bene|>oggi?", ja: "今日すでに|>うまくいったことは？" }),
  own("n44", { de: "Jeder Tag hat|>einen guten Moment.", en: "Every day has|>a good moment.", fr: "Chaque jour a|>son bon moment.", es: "Cada día tiene|>un buen momento.", it: "Ogni giorno ha|>un bel momento.", ja: "どの日にも|>いいひとときがある。" }),
  // Wachsen sehen
  own("n45", { de: "Ein Haken mehr,|>ein Baum mehr.", en: "One more tick,|>one more tree.", fr: "Une case cochée,|>un arbre de plus.", es: "Una tarea más,|>un árbol más.", it: "Una spunta in più,|>un albero in più.", ja: "ひとつ終えれば、|>木がひとつ。" }),
  own("n46", { de: "Heute|wird etwas|>wachsen.", en: "Something|will grow|>today.", fr: "Aujourd’hui,|quelque chose|>va pousser.", es: "Hoy|algo|>va a crecer.", it: "Oggi|qualcosa|>crescerà.", ja: "今日|何かが|>育つ。" }),
  own("n47", { de: "Ich darf|stolz sein|>auf das,|>was ich tue.", en: "I can be|proud|>of what|>I do.", fr: "Ce que je fais|>mérite|>ma fierté.", es: "Lo que hago|>merece|>mi orgullo.", it: "Ciò che faccio|>merita|>il mio orgoglio.", ja: "していることを|>誇りに|>思っていい。" }),
  own("n49", { de: "Schritt für Schritt|>wird es|>ein Garten.", en: "Step by step|>it becomes|>a garden.", fr: "Pas à pas|>naît|>un jardin.", es: "Paso a paso|>se hace|>un jardín.", it: "Passo dopo passo|>diventa|>un giardino.", ja: "一歩ずつ、|>庭に|>なっていく。" }),
  own("n50", { de: "Mit Freude|geht alles|>ein bisschen|>leichter.", en: "With joy|everything|>goes a little|>easier.", fr: "Dans la joie,|tout devient|>un peu|>plus léger.", es: "Con alegría|todo va|>un poco|>más fácil.", it: "Con la gioia|tutto diventa|>un po’|>più leggero.", ja: "楽しんでいると|何でも|>少し|>軽くなる。" }),
]

// German: each line found word for word in an edition of the work; several of those editions modernise the
// spelling, a check against the first prints is still open. A verse that ends on a comma in the original ends
// without a mark here, and a line that begins inside a sentence begins with a capital. English: our own renderings.
// French, Spanish, Italian, Japanese: published translations in the public domain where one was found and fits
// the form, word for word, with the source in the comment above the line; otherwise our own close rendering
// ("eigene Übersetzung"). Porchat translated the poems as prose: his words are kept, the breaks are ours; as in
// German, a line ending on : or ; in his text ends on a full stop here, and one beginning inside his sentence takes a capital.
//   Nerval: Gérard de Nerval (1808–1855), Faust, Paris, Garnier 1877, Première partie, Nuit, Wikisource,
//     https://fr.wikisource.org/wiki/Page:Goethe-Nerval_-_Faust_Garnier.djvu/59
//   Porchat: Jacques Porchat (1800–1864), Œuvres de Goethe, tome I, Paris, Hachette 1861, Wikisource,
//     https://fr.wikisource.org/wiki/Livre:Goethe_-_%C5%92uvres,_trad._Porchat,_tome_I.djvu (page as given)
//   Llorente: Teodoro Llorente (1836–1911), Fausto, Barcelona, Montaner y Simón 1905 (translated 1882),
//     https://www.gutenberg.org/ebooks/68566
// Looked for and not used: Italian, Maffei 1869 and Scalvini 1835 (Faust, too long for the form, Scalvini's
// prose archaic); Japanese, Mori Ōgai (1862–1922), Faust, Aozora Bunko 50909 (one sentence over four long lines).
// No public-domain translation of the other poems was found in these languages.
export const GOETHE: Impulse[] = [
  // fr: Nerval, p. 59, "Vous n’y atteindrez jamais si vous ne sentez pas fortement, si l’inspiration …"
  // es: Llorente, "No ha de lograrlo jamás / quien en su pecho no sienta / arder la llama violenta …"
  // it, ja: eigene Übersetzung
  goethe("g01", { de: "Wenn ihr’s|nicht fühlt,|>ihr werdet’s|>nicht erjagen", en: "If you don’t|feel it,|>you will never|>hunt it down", fr: "Vous n’y atteindrez|jamais|>si vous ne sentez pas|>fortement", es: "No ha de lograrlo|jamás|>quien en su pecho|>no sienta", it: "Se non lo sentite,|>invano|>lo inseguirete", ja: "感じなければ、|>追い求めても|>つかめない。" }, FAUST),
  // fr: Porchat, « Avertissement », djvu p. 43: "Veux-tu toujours t’égarer plus loin ? Vois, le bien est tout près :"
  // es, it, ja: eigene Übersetzung
  goethe("g02", { de: "Willst du immer|weiter schweifen?|>Sieh, das Gute|>liegt so nah.", en: "Must you always|wander further?|>See, the good|>is near at hand.", fr: "Veux-tu toujours|t’égarer plus loin ?|>Vois, le bien|>est tout près.", es: "¿Quieres siempre|ir más lejos?|>Mira, lo bueno|>está tan cerca.", it: "Vuoi sempre|vagare più lontano?|>Guarda, il bene|>è così vicino.", ja: "いつまでも|さまよい続けるのか。|>ごらん、よいものは|>すぐそばにある。" }, ERINNERUNG),
  // fr: Porchat, « Avertissement », djvu p. 43: "apprends seulement à saisir le bonheur, car le bonheur est toujours là."
  // es, it, ja: eigene Übersetzung
  goethe("g17", { de: "Lerne nur das Glück|ergreifen,|>Denn das Glück|>ist immer da.", en: "Just learn to seize|happiness,|>For happiness|>is always there.", fr: "Apprends seulement|à saisir le bonheur,|>car le bonheur|>est toujours là.", es: "Aprende a tomar|la dicha,|>pues la dicha|>siempre está ahí.", it: "Impara a cogliere|la felicità,|>perché la felicità|>è sempre qui.", ja: "幸せを|つかむことを覚えよう。|>幸せは|>いつもそこにある。" }, ERINNERUNG),
  // fr: eigene Übersetzung, after Porchat, « Espérance », djvu p. 55 ("maintenant faibles tiges, ces arbres
  //     donneront un jour de l’ombre et des fruits": too long for the lines)
  // es, it, ja: eigene Übersetzung
  goethe("g03", { de: "Jetzt nur Stangen|diese Bäume|>Geben einst noch|>Frucht und Schatten.", en: "Now mere poles,|these trees|>Will one day give|>fruit and shade.", fr: "Ces arbres,|à peine des tiges,|>donneront un jour|>ombre et fruits.", es: "Hoy solo varas,|estos árboles|>darán un día|>fruto y sombra.", it: "Ora soltanto pali,|questi alberi|>daranno un giorno|>frutti e ombra.", ja: "いまはただの棒の|この木々も|>いつか|>実と木陰をくれる。" }, HOFFNUNG),
  // fr: Porchat, « Trouvée », djvu p. 28: "maintenant elle verdoie, elle fleurit toujours."
  // es, it, ja: eigene Übersetzung
  goethe("g04", { de: "Nun zweigt|es immer|>Und blüht|>so fort.", en: "Now it keeps|branching|>And blooms|>on and on.", fr: "Maintenant|elle verdoie,|>elle fleurit|>toujours.", es: "Ahora sigue|echando ramas|>y florece|>sin cesar.", it: "Ora continua|a mettere rami|>e fiorisce|>senza fine.", ja: "いまも|枝をのばし|>花を|>咲かせつづける。" }, GEFUNDEN),
  // fr, es, it, ja: eigene Übersetzung
  goethe("g08", { de: "Die Zeit|>ist mein Besitz,|mein Acker|>ist die Zeit.", en: "Time|>is what I own,|my field|>is time.", fr: "Le temps|>est mon bien,|mon champ,|>c’est le temps.", es: "El tiempo|>es mi hacienda,|mi campo|>es el tiempo.", it: "Il tempo|>è il mio avere,|il mio campo|>è il tempo.", ja: "時こそ|>わが財産、|わが畑は|>時である。" }, DIVAN),
  // fr, es, it, ja: eigene Übersetzung
  goethe("g10", { de: "Tu nur das Rechte|in deinen Sachen;|>Das andre wird sich|>von selber machen.", en: "Do the right thing|in your affairs;|>The rest will|>take care of itself.", fr: "Fais ce qui est juste|dans tes affaires ;|>le reste se fera|>tout seul.", es: "Haz lo correcto|en tus asuntos;|>lo demás|>se hará solo.", it: "Fa’ solo il giusto|nelle tue faccende;|>il resto|>verrà da sé.", ja: "なすべきことを|ただなそう。|>あとは|>おのずとなる。" }, SPRICHWOERTLICH),
  // fr, es, it, ja: eigene Übersetzung
  goethe("g11", { de: "Glaube nur,|du hast viel getan,|>Wenn dir Geduld|>gewöhnest an.", en: "Believe you|have done much|>Once you are used|>to patience.", fr: "Crois que tu as|beaucoup fait,|>si tu t’accoutumes|>à la patience.", es: "Cree que has hecho|mucho|>si te acostumbras|>a la paciencia.", it: "Credi pure|di aver fatto molto,|>se alla pazienza|>ti abitui.", ja: "辛抱に|慣れたなら|>多くを成したと|>思ってよい。" }, SPRICHWOERTLICH),
  // fr: Porchat, « Talismans », Divan, djvu p. 553: "Dans la respiration il y a deux grâces, aspirer l’air et s’en délivrer ;"
  // es, it, ja: eigene Übersetzung
  goethe("g13", { de: "Im Atemholen|sind zweierlei Gnaden:|Die Luft einziehn,|>sich ihrer entladen.", en: "In breathing|there are two graces:|Drawing in the air,|>and letting it go.", fr: "Dans la respiration|il y a deux grâces,|aspirer l’air|>et s’en délivrer.", es: "En el respirar|hay dos gracias:|tomar el aire|>y soltarlo.", it: "Nel respiro|ci sono due grazie:|prendere l’aria|>e lasciarla andare.", ja: "息をすることには|ふたつの恵みがある。|吸うことと、|>吐き出すこと。" }, DIVAN),
  // fr, es, it, ja: eigene Übersetzung
  goethe("g14", { de: "Das Glück|deiner Tage|>Wäge nicht|>mit der Goldwaage.", en: "The happiness|of your days|>Do not weigh|>with gold scales.", fr: "Le bonheur|de tes jours,|>ne le pèse pas|>au trébuchet.", es: "La dicha|de tus días|>no la peses|>en balanza de oro.", it: "La felicità|dei tuoi giorni|>non pesarla|>col bilancino.", ja: "日々の幸せを|>金の秤で|>量らなくていい。" }, SPRICHWOERTLICH),
  // fr, es, it, ja: eigene Übersetzung
  goethe("g18", { de: "Lass nur|>die Sorge sein,|Das gibt sich|>alles schon.", en: "Just let|>the worry be,|It will all|>sort itself out.", fr: "Laisse donc|>le souci de côté,|tout cela|>s’arrangera.", es: "Deja ya|>de preocuparte,|todo eso|>se arreglará.", it: "Lascia stare|>la preoccupazione,|tutto|>si sistemerà.", ja: "心配は|>手放していい。|なにもかも|>うまくおさまる。" }, SPRICHWOERTLICH),
  // fr, es, it, ja: eigene Übersetzung
  goethe("g19", { de: "Doch soll das Kleine|je werden groß,|>So muss es sich|>rühren und regen.", en: "Yet if the small|is ever to grow great,|>It must|>stir and move.", fr: "Mais pour que le petit|devienne grand,|>il lui faut|>bouger, s’animer.", es: "Mas si lo pequeño|ha de hacerse grande,|>tiene que|>moverse y bullir.", it: "Ma se il piccolo|deve farsi grande,|>dovrà muoversi|>e darsi da fare.", ja: "小さなものが|大きくなるには、|>身を動かさねば|>ならない。" }, GOTT),
  // fr: Porchat, « Courage », djvu p. 43: "toi même fais ton chemin !" (hyphen added as today)
  // es, it, ja: eigene Übersetzung
  goethe("g20", { de: "Mache dir|>selber Bahn!", en: "Make|>your own way!", fr: "Toi-même|>fais ton chemin !", es: "¡Ábrete|>tu propio camino!", it: "Apriti|>da te la strada!", ja: "自分の道は|>自分でひらこう。" }, MUT),
]

const ALL = [...OWN, ...GOETHE]
export const impulseById = (id: string): Impulse | undefined => ALL.find((i) => i.id === id)

/**
 * Calm texts, the ones that fit sitting a while in the zen mode: joy, thanks, slowness, breath, letting go.
 * Chosen from those above, none written for it; nothing about tasks, growing or beginning.
 */
export const CALM = new Set(["n04", "n11", "n14", "n30", "n32", "n42", "n44", "g02", "g13", "g14", "g17", "g18"])
export const isCalm = (i: Impulse) => CALM.has(i.id)

/** The next calm text after this state (the zen mode): the following n whose text is calm, the moment unchanged. */
export function nextCalm(state: ImpulseState): ImpulseState {
  for (let n = state.n + 1; n < state.n + 1 + ALL.length * 2; n++) if (isCalm(impulseAt(state.seed, n))) return { ...state, n }
  return nextImpulse(state)
}

// ---------------------------------------------------------------- the order

/** A small, steady random source: the same seed gives the same order on every Mac. */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(list: T[], next: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** One round through every text, the garden's own and Goethe mixed: every fourth is a quote while quotes last. */
export function round(seed: number, cycle: number): Impulse[] {
  const next = rng(seed * 31 + cycle * 7919 + 1)
  const mine = shuffled(OWN, next)
  const quotes = shuffled(GOETHE, next)
  const out: Impulse[] = []
  while (mine.length || quotes.length) {
    if (quotes.length && (out.length % 4 === 3 || !mine.length)) out.push(quotes.shift()!)
    else out.push(mine.shift()!)
  }
  return out
}

/** The n-th impulse of a garden: no text comes twice before all have come once. */
export function impulseAt(seed: number, n: number): Impulse {
  const len = ALL.length
  const k = Math.max(0, Math.floor(n))
  return round(seed, Math.floor(k / len))[k % len]
}

// ---------------------------------------------------------------- when it changes

/** Kept in garten.json, so the same impulse stands after a restart. key: the moment it belongs to. */
export type ImpulseState = { seed: number; n: number; key: string }

export function readImpulse(raw: unknown): ImpulseState | undefined {
  const r = raw as Partial<ImpulseState> | null | undefined
  if (!r || typeof r !== "object") return undefined
  if (typeof r.seed !== "number" || !Number.isFinite(r.seed)) return undefined
  if (typeof r.n !== "number" || !Number.isFinite(r.n) || r.n < 0) return undefined
  if (typeof r.key !== "string") return undefined
  return { seed: Math.floor(r.seed), n: Math.floor(r.n), key: r.key }
}

/**
 * The moment an impulse belongs to. day: the garden's day. hour: the hour on the clock. task: the day,
 * how many tasks are done, and the task begun last, so beginning one or checking one off brings a new one;
 * pausing or setting it aside does not.
 */
export function impulseKey(every: Every, today: string, now: Date, done: number, begun: string | null): string {
  if (every === "hour") return `${today}T${String(now.getHours()).padStart(2, "0")}`
  if (every === "task") return `${today}|${done}|${begun ?? "-"}`
  return today
}

/** The state for this moment: the same while the key holds (or while held still), the next text when it changes. */
export function advanceImpulse(state: ImpulseState | undefined, key: string, hold: boolean, seed: () => number): ImpulseState {
  if (!state) return { seed: seed(), n: 0, key }
  if (state.key === key || hold) return state
  return { ...state, n: state.n + 1, key }
}

/** Another one, asked for by a click: the next text, the moment unchanged. */
export const nextImpulse = (state: ImpulseState): ImpulseState => ({ ...state, n: state.n + 1 })

/**
 * The lines of a text and the edge each stands on. "|" breaks a line, by sense; a line that begins with ">"
 * stands on the second edge, further right: the turn of the thought, the answer, the second verse.
 */
export type Line = { text: string; edge: "a" | "b" }
export const linesOf = (text: string): Line[] =>
  text.split("|").map((l) => (l.startsWith(">") ? { text: l.slice(1), edge: "b" as const } : { text: l, edge: "a" as const }))
