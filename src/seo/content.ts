import type { Lang } from './paths'

// Texts of the static algorithm pages. They live here and not in
// src/assets/i18n because those files ship with the app, which never shows
// them. {n} becomes the real number of cases when the page is built.
export interface SetText {
  title: string
  description: string
  h1: string
  intro: string[]
}

export interface PageText {
  overview: string // name of the overview page, also its breadcrumb
  overviewTitle: string
  overviewDescription: string
  overviewH1: string
  overviewIntro: string[]
  train: string
  openApp: string
  cases: string // "{n} cases"
  group: Record<'buffer' | 'corner' | 'layers', string> // {g} = the group
  layerNames: Record<'U' | 'D', string>
  layers: string // heading of an LTCT group, {t} and {w} = layer names
  columns: { letters: string; pieces: string; alg: string }
  lettering: string
  buffers: string // only on sets grouped by buffer
  commutators: string // only on sets written as commutators
  practiceH2: string
  practice: string
  otherSets: string
  credits: string
  imprint: string
  privacy: string
  language: string
  sets: Record<string, SetText>
}

const en: PageText = {
  overview: 'Algorithm lists',
  overviewTitle: 'BLD Algorithm Lists: 3-Style, LTCT, Parity | Algfolded',
  overviewDescription: 'Algorithm lists for blindfolded cubing: corner and edge commutators (3-style), 2-twists, 2-flips, 3-twists, LTCT, T2C and parity. Free to read and to practise.',
  overviewH1: 'Algorithm lists for blindfolded cubing (BLD)',
  overviewIntro: [
    'Every algorithm set that Algfolded trains, as a list you can read and search. Each page shows one algorithm per case, sorted by buffer.',
    'If you are moving on from Old Pochmann or M2, start with the commutators of your main buffer. Twists, flips and LTCT cover what is left over at the end of a solve.',
  ],
  train: 'Practise these cases',
  openApp: 'Open the trainer',
  cases: '{n} cases',
  group: { buffer: 'Buffer {g}', corner: 'Corner {g}', layers: '{g}' },
  layerNames: { U: 'top layer', D: 'bottom layer' },
  layers: '{g}: target in the {t}, twisted corner in the {w}',
  columns: { letters: 'Letters', pieces: 'Stickers', alg: 'Algorithm' },
  lettering: 'Letters follow the Speffz scheme. In the trainer you can set your own.',
  buffers: 'You can change the buffer order in the trainer. A case that contains several buffers is listed only once, under the first of them.',
  commutators: 'Algorithms are written as commutators: [A, B] means A B A\' B\', and [S: [A, B]] means S A B A\' B\' S\'. The trainer can also show the plain move sequence.',
  practiceH2: 'Practise them in the browser',
  practice: 'Algfolded is a free trainer for these algorithms. Select the cases you are learning, and slow ones come up more often. With a Bluetooth cube from GAN, MoYu or QiYi it follows your turns, recognises the algorithm you used and notices when a case went wrong. You do not need an account or a smart cube.',
  otherSets: 'Other algorithm lists',
  credits: 'Algorithms from',
  imprint: 'Imprint',
  privacy: 'Privacy',
  language: 'Language',
  sets: {
    commCorner: {
      title: 'Corner Commutators List (3-Style, BLD) | Algfolded',
      description: 'All {n} corner commutators for 3-style blindfolded solving, sorted by buffer: UFR, UFL, UBR, UBL, RDF and FDL. One algorithm per case, free to practise online.',
      h1: 'Corner commutators for 3-style',
      intro: [
        'In 3-style you solve two corner targets at a time with one commutator that cycles your buffer and both targets. There are {n} corner 3-cycles on a 3x3 in total. With a single buffer such as UFR you need 378 of them.',
        'The other buffers matter once you start floating: when a cycle breaks, you continue from another buffer instead of returning to the first one.',
      ],
    },
    commEdge: {
      title: 'Edge Commutators List (3-Style, BLD) | Algfolded',
      description: 'All {n} edge commutators for 3-style blindfolded solving, sorted by buffer from UF and UB to DL. One algorithm per case, free to practise online.',
      h1: 'Edge commutators for 3-style',
      intro: [
        'Edge 3-style solves two edge targets with one commutator and replaces M2 as the usual next step. There are {n} edge 3-cycles on a 3x3. The UF buffer alone needs 440.',
        'The lists for UB, UR, UL and the remaining buffers are for floating, so a cycle break does not cost you an extra target.',
      ],
    },
    twists2: {
      title: '2-Twist Algorithms for BLD (Corners) | Algfolded',
      description: 'All {n} corner 2-twist algorithms for blindfolded solving, sorted by buffer. Twist two corners in place with one algorithm. Free to practise online.',
      h1: 'Corner 2-twist algorithms',
      intro: [
        'A 2-twist turns two corners in place, one clockwise and one counterclockwise, and leaves the rest of the cube alone. You need it when corners are in the right spot but twisted.',
        'There are {n} cases: 28 pairs of corners, each in two directions. The letter after the slash is the sticker the second corner is twisted to.',
      ],
    },
    flips2: {
      title: '2-Flip Algorithms for BLD (Edges) | Algfolded',
      description: 'All {n} edge 2-flip algorithms for blindfolded solving, sorted by buffer. Flip two edges in place with one algorithm. Free to practise online.',
      h1: 'Edge 2-flip algorithms',
      intro: [
        'A 2-flip turns two edges over in place and leaves everything else alone. It solves flipped edges in one algorithm instead of two extra targets each.',
        'There are {n} cases, one for every pair of edges.',
      ],
    },
    twists3: {
      title: '3-Twist Algorithms for BLD (Corners) | Algfolded',
      description: 'All {n} corner 3-twist algorithms for blindfolded solving, sorted by buffer. Twist three corners in place in the same direction. Free to practise online.',
      h1: 'Corner 3-twist algorithms',
      intro: [
        'A 3-twist turns three corners in place, all in the same direction. It is the case you get when two corners are twisted the same way, because the buffer is then twisted as well.',
        'There are {n} cases: 56 sets of three corners, each clockwise and counterclockwise.',
      ],
    },
    ltct: {
      title: 'LTCT Algorithms (Last Target Corner Twist) | Algfolded',
      description: 'All {n} LTCT algorithms for blindfolded solving with the UFR buffer: last corner target, twisted corner and parity in one algorithm. Free to practise online.',
      h1: 'LTCT algorithms: Last Target Corner Twist',
      intro: [
        'LTCT is for solves with parity that also have a twisted corner. One algorithm solves the last corner target from UFR, untwists the other corner and swaps UF and UR.',
        'There are {n} cases in four groups. The first letter of a group says which layer the target is in, the second which layer the twisted corner is in.',
      ],
    },
    t2c: {
      title: 'T2C Algorithms (Twisted 2 Corners, BLD) | Algfolded',
      description: 'All {n} T2C algorithms for blindfolded solving: two corners left to swap, the UFR buffer twisted, and parity, solved in one algorithm. Free to practise online.',
      h1: 'T2C algorithms: Twisted 2 Corners',
      intro: [
        'T2C covers the end of a solve where two corners still have to be swapped and the UFR buffer itself is twisted. One algorithm solves all three corners and swaps UF and UR.',
        'There are {n} cases. The letters are the three targets you would memorise when starting from the next buffer.',
      ],
    },
    parities: {
      title: 'BLD Parity Algorithms List (3-Style) | Algfolded',
      description: '{n} parity algorithms for blindfolded solving, sorted by corner buffer and edge swap. Swap two corners and two edges in one algorithm. Free to practise online.',
      h1: 'Parity algorithms for blindfolded solving',
      intro: [
        'With parity, one corner target is left over and two edges have to be swapped. A parity algorithm does both: it swaps the corner buffer with the last target and swaps two edges.',
        'This list has {n} cases, grouped by corner buffer. The most common edge swap is UF-UR and comes first.',
      ],
    },
  },
}

const de: PageText = {
  overview: 'Algorithmenlisten',
  overviewTitle: 'BLD-Algorithmen: 3-Style, LTCT, Parity | Algfolded',
  overviewDescription: 'Algorithmenlisten für Blindfolded Cubing: Corner- und Edge-Commutators (3-Style), 2-Twists, 2-Flips, 3-Twists, LTCT, T2C und Parity. Kostenlos nachschlagen und üben.',
  overviewH1: 'Algorithmenlisten für Blindfolded Cubing (BLD)',
  overviewIntro: [
    'Alle Algorithmensets, die du mit Algfolded trainieren kannst, als Listen zum Nachschlagen. Jede Seite zeigt einen Algorithmus pro Fall, sortiert nach Buffer.',
    'Wenn du von Old Pochmann oder M2 kommst, beginne mit den Commutators deines Hauptbuffers. Twists, Flips und LTCT decken ab, was am Ende eines Solves übrig bleibt.',
  ],
  train: 'Diese Fälle üben',
  openApp: 'Trainer öffnen',
  cases: '{n} Fälle',
  group: { buffer: 'Buffer {g}', corner: 'Ecke {g}', layers: '{g}' },
  layerNames: { U: 'oberen Ebene', D: 'unteren Ebene' },
  layers: '{g}: Target in der {t}, verdrehte Ecke in der {w}',
  columns: { letters: 'Buchstaben', pieces: 'Sticker', alg: 'Algorithmus' },
  lettering: 'Die Buchstaben folgen dem Speffz-Schema. Im Trainer kannst du deine eigenen einstellen.',
  buffers: 'Die Bufferreihenfolge lässt sich im Trainer ändern. Ein Fall mit mehreren Buffern steht nur einmal in der Liste, beim ersten davon.',
  commutators: 'Die Algorithmen sind als Commutators geschrieben: [A, B] heisst A B A\' B\', und [S: [A, B]] heisst S A B A\' B\' S\'. Der Trainer zeigt auf Wunsch auch die ausgeschriebene Zugfolge.',
  practiceH2: 'Im Browser üben',
  practice: 'Algfolded ist ein kostenloser Trainer für diese Algorithmen. Du wählst die Fälle, die du gerade lernst, und langsame kommen öfter dran. Mit einem Bluetooth-Cube von GAN, MoYu oder QiYi verfolgt er deine Züge, erkennt den verwendeten Algorithmus und merkt, wenn ein Fall schiefgeht. Du brauchst weder ein Konto noch einen Smart Cube.',
  otherSets: 'Weitere Algorithmenlisten',
  credits: 'Algorithmen von',
  imprint: 'Impressum',
  privacy: 'Datenschutz',
  language: 'Sprache',
  sets: {
    commCorner: {
      title: 'Corner-Commutators: Liste für 3-Style | Algfolded',
      description: 'Alle {n} Corner-Commutators für 3-Style im Blindfolded Cubing, sortiert nach Buffer: UFR, UFL, UBR, UBL, RDF und FDL. Ein Algorithmus pro Fall, kostenlos online üben.',
      h1: 'Corner-Commutators für 3-Style',
      intro: [
        'Mit 3-Style löst du zwei Ecken-Targets auf einmal: Ein Commutator tauscht deinen Buffer und beide Targets im Kreis. Auf dem 3x3 gibt es insgesamt {n} solche Eckenzyklen. Mit einem einzigen Buffer wie UFR brauchst du davon 378.',
        'Die anderen Buffer werden beim Floating wichtig: Bricht ein Zyklus ab, machst du von einem anderen Buffer aus weiter, statt zum ersten zurückzukehren.',
      ],
    },
    commEdge: {
      title: 'Edge-Commutators: Liste für 3-Style | Algfolded',
      description: 'Alle {n} Edge-Commutators für 3-Style im Blindfolded Cubing, sortiert nach Buffer von UF und UB bis DL. Ein Algorithmus pro Fall, kostenlos online üben.',
      h1: 'Edge-Commutators für 3-Style',
      intro: [
        'Bei Kanten löst 3-Style zwei Targets mit einem Commutator und ist der übliche nächste Schritt nach M2. Auf dem 3x3 gibt es {n} Kantenzyklen. Allein der UF-Buffer braucht 440.',
        'Die Listen für UB, UR, UL und die übrigen Buffer sind fürs Floating, damit dich ein Cycle Break kein zusätzliches Target kostet.',
      ],
    },
    twists2: {
      title: '2-Twist-Algorithmen für BLD (Ecken) | Algfolded',
      description: 'Alle {n} Algorithmen für 2-Twists der Ecken im Blindfolded Cubing, sortiert nach Buffer. Zwei Ecken mit einem Algorithmus an Ort drehen. Kostenlos online üben.',
      h1: '2-Twist-Algorithmen für Ecken',
      intro: [
        'Ein 2-Twist dreht zwei Ecken an Ort, eine im und eine gegen den Uhrzeigersinn, und lässt den Rest des Cubes unverändert. Du brauchst ihn, wenn Ecken am richtigen Platz, aber verdreht sind.',
        'Es gibt {n} Fälle: 28 Eckenpaare in je zwei Richtungen. Der Buchstabe nach dem Schrägstrich ist der Sticker, auf den die zweite Ecke gedreht ist.',
      ],
    },
    flips2: {
      title: '2-Flip-Algorithmen für BLD (Kanten) | Algfolded',
      description: 'Alle {n} Algorithmen für 2-Flips der Kanten im Blindfolded Cubing, sortiert nach Buffer. Zwei Kanten mit einem Algorithmus an Ort kippen. Kostenlos online üben.',
      h1: '2-Flip-Algorithmen für Kanten',
      intro: [
        'Ein 2-Flip kippt zwei Kanten an Ort und lässt alles andere unverändert. So löst du gekippte Kanten mit einem Algorithmus statt mit je zwei zusätzlichen Targets.',
        'Es gibt {n} Fälle, einen für jedes Kantenpaar.',
      ],
    },
    twists3: {
      title: '3-Twist-Algorithmen für BLD (Ecken) | Algfolded',
      description: 'Alle {n} Algorithmen für 3-Twists der Ecken im Blindfolded Cubing, sortiert nach Buffer. Drei Ecken in dieselbe Richtung an Ort drehen. Kostenlos online üben.',
      h1: '3-Twist-Algorithmen für Ecken',
      intro: [
        'Ein 3-Twist dreht drei Ecken an Ort, alle in dieselbe Richtung. Du triffst ihn an, wenn zwei Ecken gleich verdreht sind, denn dann ist auch der Buffer verdreht.',
        'Es gibt {n} Fälle: 56 Dreiergruppen von Ecken, je im und gegen den Uhrzeigersinn.',
      ],
    },
    ltct: {
      title: 'LTCT-Algorithmen (Last Target Corner Twist) | Algfolded',
      description: 'Alle {n} LTCT-Algorithmen für Blindfolded Cubing mit UFR-Buffer: letztes Ecken-Target, verdrehte Ecke und Parity in einem Algorithmus. Kostenlos online üben.',
      h1: 'LTCT-Algorithmen: Last Target Corner Twist',
      intro: [
        'LTCT ist für Solves mit Parity, in denen zusätzlich eine Ecke verdreht ist. Ein Algorithmus löst das letzte Ecken-Target von UFR aus, dreht die andere Ecke richtig und tauscht UF und UR.',
        'Es gibt {n} Fälle in vier Gruppen. Der erste Buchstabe einer Gruppe sagt, in welcher Ebene das Target liegt, der zweite, in welcher die verdrehte Ecke liegt.',
      ],
    },
    t2c: {
      title: 'T2C-Algorithmen (Twisted 2 Corners, BLD) | Algfolded',
      description: 'Alle {n} T2C-Algorithmen für Blindfolded Cubing: zwei vertauschte Ecken, verdrehter UFR-Buffer und Parity in einem Algorithmus. Kostenlos online üben.',
      h1: 'T2C-Algorithmen: Twisted 2 Corners',
      intro: [
        'T2C ist für das Ende eines Solves, wenn noch zwei Ecken vertauscht sind und der UFR-Buffer selbst verdreht ist. Ein Algorithmus löst alle drei Ecken und tauscht UF und UR.',
        'Es gibt {n} Fälle. Die Buchstaben sind die drei Targets, die du dir vom nächsten Buffer aus merken würdest.',
      ],
    },
    parities: {
      title: 'Parity-Algorithmen für BLD (3-Style) | Algfolded',
      description: '{n} Parity-Algorithmen für Blindfolded Cubing, sortiert nach Ecken-Buffer und Kantentausch. Zwei Ecken und zwei Kanten in einem Algorithmus tauschen. Kostenlos online üben.',
      h1: 'Parity-Algorithmen für Blindfolded Cubing',
      intro: [
        'Bei Parity bleibt ein Ecken-Target übrig, und zwei Kanten müssen getauscht werden. Ein Parity-Algorithmus erledigt beides: Er tauscht den Ecken-Buffer mit dem letzten Target und zwei Kanten miteinander.',
        'Diese Liste hat {n} Fälle, gruppiert nach Ecken-Buffer. Der häufigste Kantentausch ist UF-UR und steht zuoberst.',
      ],
    },
  },
}

const fr: PageText = {
  overview: 'Listes d\'algorithmes',
  overviewTitle: 'Algorithmes BLD : 3-Style, LTCT, Parité | Algfolded',
  overviewDescription: 'Listes d\'algorithmes pour le cubing à l\'aveugle : commutateurs de coins et d\'arêtes (3-style), 2-twists, 2-flips, 3-twists, LTCT, T2C et parité. Consultation et entraînement gratuits.',
  overviewH1: 'Listes d\'algorithmes pour le cubing à l\'aveugle (BLD)',
  overviewIntro: [
    'Tous les sets d\'algorithmes que vous pouvez travailler avec Algfolded, sous forme de listes. Chaque page donne un algorithme par cas, classé par buffer.',
    'Si vous venez d\'Old Pochmann ou de M2, commencez par les commutateurs de votre buffer principal. Les twists, les flips et LTCT couvrent ce qui reste à la fin d\'une résolution.',
  ],
  train: 'Travailler ces cas',
  openApp: 'Ouvrir l\'entraîneur',
  cases: '{n} cas',
  group: { buffer: 'Buffer {g}', corner: 'Coin {g}', layers: '{g}' },
  layerNames: { U: 'couche du haut', D: 'couche du bas' },
  layers: '{g} : cible dans la {t}, coin tourné dans la {w}',
  columns: { letters: 'Lettres', pieces: 'Stickers', alg: 'Algorithme' },
  lettering: 'Les lettres suivent le schéma Speffz. Dans l\'entraîneur, vous pouvez définir les vôtres.',
  buffers: 'L\'ordre des buffers est modifiable dans l\'entraîneur. Un cas qui contient plusieurs buffers n\'apparaît qu\'une fois, sous le premier d\'entre eux.',
  commutators: 'Les algorithmes sont écrits sous forme de commutateurs : [A, B] signifie A B A\' B\', et [S: [A, B]] signifie S A B A\' B\' S\'. L\'entraîneur peut aussi afficher la suite de mouvements complète.',
  practiceH2: 'S\'entraîner dans le navigateur',
  practice: 'Algfolded est un entraîneur gratuit pour ces algorithmes. Vous choisissez les cas que vous apprenez, et les plus lents reviennent plus souvent. Avec un cube Bluetooth GAN, MoYu ou QiYi, il suit vos mouvements, reconnaît l\'algorithme utilisé et remarque quand un cas est raté. Ni compte ni smart cube ne sont nécessaires.',
  otherSets: 'Autres listes d\'algorithmes',
  credits: 'Algorithmes de',
  imprint: 'Mentions légales',
  privacy: 'Confidentialité',
  language: 'Langue',
  sets: {
    commCorner: {
      title: 'Commutateurs de coins : liste 3-Style | Algfolded',
      description: 'Les {n} commutateurs de coins pour le 3-style à l\'aveugle, classés par buffer : UFR, UFL, UBR, UBL, RDF et FDL. Un algorithme par cas, entraînement gratuit en ligne.',
      h1: 'Commutateurs de coins pour le 3-style',
      intro: [
        'En 3-style, vous résolvez deux cibles de coins à la fois avec un commutateur qui fait tourner le buffer et les deux cibles. Il existe {n} 3-cycles de coins sur un 3x3. Avec un seul buffer comme UFR, il en faut 378.',
        'Les autres buffers servent au floating : quand un cycle se termine, vous continuez depuis un autre buffer au lieu de revenir au premier.',
      ],
    },
    commEdge: {
      title: 'Commutateurs d\'arêtes : liste 3-Style | Algfolded',
      description: 'Les {n} commutateurs d\'arêtes pour le 3-style à l\'aveugle, classés par buffer, de UF et UB à DL. Un algorithme par cas, entraînement gratuit en ligne.',
      h1: 'Commutateurs d\'arêtes pour le 3-style',
      intro: [
        'Pour les arêtes, le 3-style résout deux cibles avec un commutateur. C\'est l\'étape habituelle après M2. Il existe {n} 3-cycles d\'arêtes sur un 3x3. Le buffer UF en demande 440 à lui seul.',
        'Les listes pour UB, UR, UL et les autres buffers servent au floating, pour qu\'un nouveau cycle ne coûte pas de cible supplémentaire.',
      ],
    },
    twists2: {
      title: 'Algorithmes 2-Twist pour le BLD (coins) | Algfolded',
      description: 'Les {n} algorithmes de 2-twist des coins pour le cubing à l\'aveugle, classés par buffer. Deux coins tournés sur place en un algorithme. Entraînement gratuit en ligne.',
      h1: 'Algorithmes de 2-twist des coins',
      intro: [
        'Un 2-twist tourne deux coins sur place, l\'un dans le sens horaire et l\'autre dans le sens antihoraire, sans toucher au reste du cube. Il sert quand des coins sont bien placés mais mal orientés.',
        'Il y a {n} cas : 28 paires de coins, chacune dans deux sens. La lettre après la barre oblique est le sticker vers lequel le second coin est tourné.',
      ],
    },
    flips2: {
      title: 'Algorithmes 2-Flip pour le BLD (arêtes) | Algfolded',
      description: 'Les {n} algorithmes de 2-flip des arêtes pour le cubing à l\'aveugle, classés par buffer. Deux arêtes retournées sur place en un algorithme. Entraînement gratuit en ligne.',
      h1: 'Algorithmes de 2-flip des arêtes',
      intro: [
        'Un 2-flip retourne deux arêtes sur place sans toucher au reste. Il résout les arêtes retournées en un algorithme au lieu de deux cibles supplémentaires chacune.',
        'Il y a {n} cas, un pour chaque paire d\'arêtes.',
      ],
    },
    twists3: {
      title: 'Algorithmes 3-Twist pour le BLD (coins) | Algfolded',
      description: 'Les {n} algorithmes de 3-twist des coins pour le cubing à l\'aveugle, classés par buffer. Trois coins tournés sur place dans le même sens. Entraînement gratuit en ligne.',
      h1: 'Algorithmes de 3-twist des coins',
      intro: [
        'Un 3-twist tourne trois coins sur place, tous dans le même sens. Il apparaît quand deux coins sont tournés dans le même sens, car le buffer est alors tourné lui aussi.',
        'Il y a {n} cas : 56 groupes de trois coins, chacun dans le sens horaire et antihoraire.',
      ],
    },
    ltct: {
      title: 'Algorithmes LTCT (Last Target Corner Twist) | Algfolded',
      description: 'Les {n} algorithmes LTCT pour le cubing à l\'aveugle avec le buffer UFR : dernière cible, coin tourné et parité en un algorithme. Entraînement gratuit en ligne.',
      h1: 'Algorithmes LTCT : Last Target Corner Twist',
      intro: [
        'LTCT concerne les résolutions avec parité où un coin est en plus tourné. Un seul algorithme résout la dernière cible depuis UFR, réoriente l\'autre coin et échange UF et UR.',
        'Il y a {n} cas en quatre groupes. La première lettre d\'un groupe indique la couche de la cible, la seconde celle du coin tourné.',
      ],
    },
    t2c: {
      title: 'Algorithmes T2C (Twisted 2 Corners, BLD) | Algfolded',
      description: 'Les {n} algorithmes T2C pour le cubing à l\'aveugle : deux coins à échanger, buffer UFR tourné et parité en un algorithme. Entraînement gratuit en ligne.',
      h1: 'Algorithmes T2C : Twisted 2 Corners',
      intro: [
        'T2C concerne la fin d\'une résolution où deux coins restent à échanger et où le buffer UFR est lui-même tourné. Un seul algorithme résout les trois coins et échange UF et UR.',
        'Il y a {n} cas. Les lettres sont les trois cibles que vous mémoriseriez en partant du buffer suivant.',
      ],
    },
    parities: {
      title: 'Algorithmes de parité pour le BLD (3-Style) | Algfolded',
      description: '{n} algorithmes de parité pour le cubing à l\'aveugle, classés par buffer de coin et échange d\'arêtes. Deux coins et deux arêtes échangés en un algorithme. Entraînement gratuit.',
      h1: 'Algorithmes de parité pour le cubing à l\'aveugle',
      intro: [
        'En cas de parité, il reste une cible de coin et deux arêtes à échanger. Un algorithme de parité fait les deux : il échange le buffer de coin avec la dernière cible, et deux arêtes entre elles.',
        'Cette liste contient {n} cas, groupés par buffer de coin. L\'échange d\'arêtes le plus courant est UF-UR et vient en premier.',
      ],
    },
  },
}

const it: PageText = {
  overview: 'Liste di algoritmi',
  overviewTitle: 'Algoritmi BLD: 3-Style, LTCT, Parità | Algfolded',
  overviewDescription: 'Liste di algoritmi per il cubing alla cieca: commutatori di angoli e spigoli (3-style), 2-twist, 2-flip, 3-twist, LTCT, T2C e parità. Da consultare e praticare gratis.',
  overviewH1: 'Liste di algoritmi per il cubing alla cieca (BLD)',
  overviewIntro: [
    'Tutti i set di algoritmi che puoi allenare con Algfolded, come liste da consultare. Ogni pagina mostra un algoritmo per caso, ordinato per buffer.',
    'Se vieni da Old Pochmann o M2, inizia dai commutatori del tuo buffer principale. Twist, flip e LTCT coprono ciò che resta alla fine di una risoluzione.',
  ],
  train: 'Allena questi casi',
  openApp: 'Apri il trainer',
  cases: '{n} casi',
  group: { buffer: 'Buffer {g}', corner: 'Angolo {g}', layers: '{g}' },
  layerNames: { U: 'nello strato superiore', D: 'nello strato inferiore' },
  layers: '{g}: target {t}, angolo ruotato {w}',
  columns: { letters: 'Lettere', pieces: 'Sticker', alg: 'Algoritmo' },
  lettering: 'Le lettere seguono lo schema Speffz. Nel trainer puoi impostare le tue.',
  buffers: 'L\'ordine dei buffer si può cambiare nel trainer. Un caso che contiene più buffer compare una sola volta, sotto il primo di essi.',
  commutators: 'Gli algoritmi sono scritti come commutatori: [A, B] significa A B A\' B\', e [S: [A, B]] significa S A B A\' B\' S\'. Il trainer può mostrare anche la sequenza completa di mosse.',
  practiceH2: 'Allenarsi nel browser',
  practice: 'Algfolded è un trainer gratuito per questi algoritmi. Scegli i casi che stai imparando, e quelli lenti tornano più spesso. Con un cubo Bluetooth GAN, MoYu o QiYi segue le tue mosse, riconosce l\'algoritmo usato e si accorge quando un caso va storto. Non servono né un account né uno smart cube.',
  otherSets: 'Altre liste di algoritmi',
  credits: 'Algoritmi da',
  imprint: 'Note legali',
  privacy: 'Privacy',
  language: 'Lingua',
  sets: {
    commCorner: {
      title: 'Commutatori degli angoli: lista 3-Style | Algfolded',
      description: 'Tutti i {n} commutatori degli angoli per il 3-style alla cieca, ordinati per buffer: UFR, UFL, UBR, UBL, RDF e FDL. Un algoritmo per caso, da praticare gratis online.',
      h1: 'Commutatori degli angoli per il 3-style',
      intro: [
        'Nel 3-style risolvi due target di angoli alla volta con un commutatore che scambia in ciclo il buffer e i due target. Su un 3x3 esistono {n} 3-cicli di angoli. Con un solo buffer come UFR ne servono 378.',
        'Gli altri buffer servono per il floating: quando un ciclo si chiude, continui da un altro buffer invece di tornare al primo.',
      ],
    },
    commEdge: {
      title: 'Commutatori degli spigoli: lista 3-Style | Algfolded',
      description: 'Tutti i {n} commutatori degli spigoli per il 3-style alla cieca, ordinati per buffer da UF e UB a DL. Un algoritmo per caso, da praticare gratis online.',
      h1: 'Commutatori degli spigoli per il 3-style',
      intro: [
        'Per gli spigoli il 3-style risolve due target con un commutatore ed è il passo abituale dopo M2. Su un 3x3 esistono {n} 3-cicli di spigoli. Il solo buffer UF ne richiede 440.',
        'Le liste per UB, UR, UL e gli altri buffer servono per il floating, così un nuovo ciclo non costa un target in più.',
      ],
    },
    twists2: {
      title: 'Algoritmi 2-Twist per BLD (angoli) | Algfolded',
      description: 'Tutti i {n} algoritmi 2-twist degli angoli per il cubing alla cieca, ordinati per buffer. Due angoli ruotati sul posto con un algoritmo. Da praticare gratis online.',
      h1: 'Algoritmi 2-twist degli angoli',
      intro: [
        'Un 2-twist ruota due angoli sul posto, uno in senso orario e uno in senso antiorario, senza toccare il resto del cubo. Serve quando degli angoli sono al posto giusto ma ruotati.',
        'I casi sono {n}: 28 coppie di angoli, ciascuna in due versi. La lettera dopo la barra è lo sticker verso cui è ruotato il secondo angolo.',
      ],
    },
    flips2: {
      title: 'Algoritmi 2-Flip per BLD (spigoli) | Algfolded',
      description: 'Tutti i {n} algoritmi 2-flip degli spigoli per il cubing alla cieca, ordinati per buffer. Due spigoli girati sul posto con un algoritmo. Da praticare gratis online.',
      h1: 'Algoritmi 2-flip degli spigoli',
      intro: [
        'Un 2-flip gira due spigoli sul posto senza toccare il resto. Risolve gli spigoli girati con un algoritmo invece di due target in più per ciascuno.',
        'I casi sono {n}, uno per ogni coppia di spigoli.',
      ],
    },
    twists3: {
      title: 'Algoritmi 3-Twist per BLD (angoli) | Algfolded',
      description: 'Tutti i {n} algoritmi 3-twist degli angoli per il cubing alla cieca, ordinati per buffer. Tre angoli ruotati sul posto nello stesso verso. Da praticare gratis online.',
      h1: 'Algoritmi 3-twist degli angoli',
      intro: [
        'Un 3-twist ruota tre angoli sul posto, tutti nello stesso verso. Capita quando due angoli sono ruotati nello stesso verso, perché allora è ruotato anche il buffer.',
        'I casi sono {n}: 56 gruppi di tre angoli, ciascuno in senso orario e antiorario.',
      ],
    },
    ltct: {
      title: 'Algoritmi LTCT (Last Target Corner Twist) | Algfolded',
      description: 'Tutti i {n} algoritmi LTCT per il cubing alla cieca con buffer UFR: ultimo target, angolo ruotato e parità in un algoritmo. Da praticare gratis online.',
      h1: 'Algoritmi LTCT: Last Target Corner Twist',
      intro: [
        'LTCT serve nelle risoluzioni con parità in cui c\'è anche un angolo ruotato. Un algoritmo risolve l\'ultimo target da UFR, raddrizza l\'altro angolo e scambia UF e UR.',
        'I casi sono {n} in quattro gruppi. La prima lettera di un gruppo indica lo strato del target, la seconda quello dell\'angolo ruotato.',
      ],
    },
    t2c: {
      title: 'Algoritmi T2C (Twisted 2 Corners, BLD) | Algfolded',
      description: 'Tutti i {n} algoritmi T2C per il cubing alla cieca: due angoli da scambiare, buffer UFR ruotato e parità in un algoritmo. Da praticare gratis online.',
      h1: 'Algoritmi T2C: Twisted 2 Corners',
      intro: [
        'T2C riguarda la fine di una risoluzione in cui restano due angoli da scambiare e il buffer UFR stesso è ruotato. Un algoritmo risolve tutti e tre gli angoli e scambia UF e UR.',
        'I casi sono {n}. Le lettere sono i tre target che memorizzeresti partendo dal buffer successivo.',
      ],
    },
    parities: {
      title: 'Algoritmi di parità per BLD (3-Style) | Algfolded',
      description: '{n} algoritmi di parità per il cubing alla cieca, ordinati per buffer e scambio di spigoli. Due angoli e due spigoli scambiati con un algoritmo. Da praticare gratis online.',
      h1: 'Algoritmi di parità per il cubing alla cieca',
      intro: [
        'Con la parità resta un target di angolo e vanno scambiati due spigoli. Un algoritmo di parità fa entrambe le cose: scambia il buffer con l\'ultimo target e due spigoli tra loro.',
        'Questa lista contiene {n} casi, raggruppati per buffer. Lo scambio di spigoli più comune è UF-UR e viene per primo.',
      ],
    },
  },
}

export const TEXT: Record<Lang, PageText> = { en, de, fr, it }
