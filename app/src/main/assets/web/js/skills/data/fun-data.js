// Contenuti per giochi e conversazione (scritti per Klark). Per aggiungerne basta allungare gli elenchi.

export const FACTS = [
  'Il miele non scade mai: negli scavi delle piramidi ne hanno trovato di ancora commestibile dopo migliaia di anni.',
  'I polpi hanno tre cuori e il sangue blu.',
  'Una giornata su Venere dura più del suo anno: il pianeta ruota su se stesso più lentamente di quanto giri intorno al Sole.',
  'Le banane sono leggermente radioattive, per via del potassio che contengono. Niente paura: ne servirebbero milioni per farle male.',
  'Il cuore di una balenottera azzurra è grande quanto una piccola automobile.',
  'La Torre Eiffel d\'estate si allunga di circa quindici centimetri per il calore.',
  'Le lontre dormono tenendosi per mano per non allontanarsi con la corrente.',
  'Un fulmine è circa cinque volte più caldo della superficie del Sole.',
  'In Italia ci sono più siti patrimonio UNESCO che in quasi ogni altro paese al mondo.',
  'Le formiche non dormono come noi: fanno centinaia di micro sonnellini al giorno.',
  'Il nome "pizza margherita" viene dalla regina Margherita di Savoia, a fine Ottocento.',
  'Le stelle marine non hanno cervello, eppure si muovono e cacciano.',
  'Il corpo umano contiene abbastanza ferro da fare un piccolo chiodo.',
  'Gli squali esistevano già prima degli alberi.',
  'Il Colosseo poteva ospitare circa cinquantamila spettatori.',
  'Le farfalle sentono il sapore con le zampe.',
  'Un giorno sulla Terra si allunga di qualche millisecondo ogni secolo.',
  'Il ghepardo può passare da zero a cento chilometri orari in circa tre secondi.',
  'La parola "ciao" viene dal veneziano "s-ciàvo", cioè "sono suo servitore".',
  'I koala dormono fino a venti ore al giorno.',
  'Su Marte i tramonti sono azzurri.',
  'Le api riconoscono i volti umani.',
  'Il Mar Mediterraneo è collegato all\'oceano solo dallo stretto di Gibilterra, largo appena quattordici chilometri.',
  'Il vetro, molto lentamente, non scorre: è un mito che le vetrate antiche siano più spesse in basso per questo motivo.',
  'Il primo SMS della storia, nel 1992, diceva semplicemente "Buon Natale".',
];

export const MOTIVATION = [
  'Ogni grande risultato è fatto di piccoli passi fatti con costanza. Il prossimo tocca a lei.',
  'Non serve essere perfetti per iniziare, ma serve iniziare per diventare bravi.',
  'La fatica di oggi è la forza di domani.',
  'Chi si ferma alla prima difficoltà non saprà mai cosa c\'era dopo la seconda.',
  'Le scuse non costruiscono niente. Le azioni sì.',
  'Un giorno o il primo giorno: decida lei.',
  'Il talento conta, ma la disciplina vince quasi sempre.',
  'Si concentri su ciò che può controllare. Il resto è rumore.',
  'Anche il viaggio più lungo comincia con un passo. Ed è il più importante.',
  'Gli errori non sono fallimenti: sono lezioni pagate in anticipo.',
];

export const PROVERBS = [
  'Chi va piano va sano e va lontano.',
  'Meglio un uovo oggi che una gallina domani.',
  'Chi fa da sé fa per tre.',
  'Tra il dire e il fare c\'è di mezzo il mare.',
  'L\'appetito vien mangiando.',
  'Chi dorme non piglia pesci.',
  'Non tutte le ciambelle riescono col buco.',
  'A caval donato non si guarda in bocca.',
  'Chi trova un amico trova un tesoro.',
  'Rosso di sera, bel tempo si spera.',
  'Il mattino ha l\'oro in bocca.',
  'Chi semina vento raccoglie tempesta.',
  'Ogni lasciata è persa.',
  'Patti chiari, amicizia lunga.',
  'Paese che vai, usanza che trovi.',
];

export const RIDDLES = [
  { q: 'Più ne togli e più diventa grande. Che cos\'è?', a: ['buca', 'buco', 'fossa'], say: 'Una buca!' },
  { q: 'Ha i denti ma non morde. Che cos\'è?', a: ['pettine', 'forchetta', 'sega', 'chiave'], say: 'Il pettine!' },
  { q: 'Ha un collo ma non ha la testa. Che cos\'è?', a: ['bottiglia', 'maglia', 'camicia'], say: 'La bottiglia!' },
  { q: 'Cade sempre ma non si fa mai male. Che cos\'è?', a: ['pioggia', 'neve', 'foglia'], say: 'La pioggia!' },
  { q: 'Più è calda e più è fresca. Che cos\'è?', a: ['pane', 'pagnotta'], say: 'Il pane!' },
  { q: 'Ha le lancette ma non è un soldato. Che cos\'è?', a: ['orologio', 'sveglia'], say: 'L\'orologio!' },
  { q: 'Se la nomini sparisce. Che cos\'è?', a: ['silenzio'], say: 'Il silenzio!' },
  { q: 'Ha le chiavi ma non apre nessuna porta. Che cos\'è?', a: ['pianoforte', 'tastiera', 'piano'], say: 'Il pianoforte!' },
  { q: 'Ti segue di giorno e sparisce di notte. Che cos\'è?', a: ['ombra'], say: 'L\'ombra!' },
  { q: 'Ha un occhio solo ma non vede. Che cos\'è?', a: ['ago', 'ciclone', 'uragano'], say: 'L\'ago!' },
  { q: 'Gira per tutta la casa ma resta sempre nello stesso posto. Che cos\'è?', a: ['muro', 'pareti', 'parete'], say: 'Il muro!' },
  { q: 'Più ci metti dentro e meno pesa. Che cos\'è?', a: ['buco', 'buchi', 'palloncino'], say: 'Un buco!' },
];

export const QUIZ = [
  { q: 'Qual è il fiume più lungo d\'Italia?', o: ['Po', 'Tevere', 'Arno'], a: 0 },
  { q: 'In che anno è caduto il muro di Berlino?', o: ['1989', '1991', '1985'], a: 0 },
  { q: 'Qual è il pianeta più grande del sistema solare?', o: ['Saturno', 'Giove', 'Nettuno'], a: 1 },
  { q: 'Chi ha dipinto la Gioconda?', o: ['Michelangelo', 'Raffaello', 'Leonardo'], a: 2 },
  { q: 'Qual è la capitale dell\'Australia?', o: ['Sydney', 'Canberra', 'Melbourne'], a: 1 },
  { q: 'Quante regioni ha l\'Italia?', o: ['venti', 'diciotto', 'ventidue'], a: 0 },
  { q: 'Qual è l\'elemento chimico con simbolo O?', o: ['oro', 'osmio', 'ossigeno'], a: 2 },
  { q: 'In che città si trova la Mole Antonelliana?', o: ['Milano', 'Torino', 'Genova'], a: 1 },
  { q: 'Quanti giocatori ha una squadra di calcio in campo?', o: ['undici', 'dieci', 'dodici'], a: 0 },
  { q: 'Qual è il monte più alto d\'Europa occidentale?', o: ['Cervino', 'Monte Rosa', 'Monte Bianco'], a: 2 },
  { q: 'Chi ha scritto la Divina Commedia?', o: ['Petrarca', 'Dante', 'Boccaccio'], a: 1 },
  { q: 'Qual è l\'animale terrestre più veloce?', o: ['ghepardo', 'leone', 'antilope'], a: 0 },
  { q: 'Quanti continenti ci sono, secondo la suddivisione più comune in Italia?', o: ['cinque', 'sei', 'sette'], a: 0 },
  { q: 'In che anno l\'uomo è arrivato sulla Luna?', o: ['1965', '1969', '1972'], a: 1 },
  { q: 'Qual è la lingua più parlata al mondo come lingua madre?', o: ['inglese', 'spagnolo', 'cinese'], a: 2 },
  { q: 'Qual è il mare che bagna Venezia?', o: ['Tirreno', 'Adriatico', 'Ionio'], a: 1 },
  { q: 'Quante ossa ha il corpo umano adulto, circa?', o: ['centocinquanta', 'duecentosei', 'trecento'], a: 1 },
  { q: 'Quale nazionale ha vinto più Mondiali di calcio?', o: ['Italia', 'Germania', 'Brasile'], a: 2 },
];

export const STORIES = [
  'C\'era una volta un piccolo faro su uno scoglio lontano. Ogni notte accendeva la sua luce, anche se nessuna nave passava. Una sera di tempesta, una barchetta di pescatori si perse nel buio, vide quella luce e tornò a casa. Da allora il faro capì che vale la pena brillare anche quando sembra che nessuno guardi.',
  'Un vecchio orologiaio aveva un orologio che andava sempre cinque minuti avanti. Tutti gli dicevano di aggiustarlo. Lui rispondeva: così arrivo sempre puntuale agli appuntamenti importanti. Il giorno in cui lo aggiustò perse il treno. Morale: certi difetti, a volte, sono il nostro modo di essere pronti.',
  'Una formica e una cicala si incontrarono a dicembre. La cicala, questa volta, aveva messo da parte qualcosa: canzoni registrate, che vendeva alle feste. La formica, che aveva lavorato tutta l\'estate, le comprò un biglietto per il suo concerto. Morale: c\'è spazio sia per chi lavora sia per chi fa sognare.',
  'Un robot di nome Bit voleva imparare a ridere. Lesse mille barzellette ma non capiva. Poi un bambino inciampò, si rialzò e scoppiò a ridere di sé stesso. Bit capì: si ride meglio quando non ci si prende troppo sul serio.',
  'In un paesino di montagna c\'era un ponte di legno che scricchiolava. Tutti avevano paura di attraversarlo, finché un giorno il nonno del paese lo percorse fischiettando. Disse: il ponte scricchiola perché è vivo, non perché è rotto. Il giorno dopo tutti lo attraversavano cantando.',
];

export const COMPLIMENTS = [
  'Ha un ottimo gusto, {h}: ha scelto me come assistente.',
  'Le sue domande sono sempre più intelligenti, devo stare al passo.',
  'Con lei la giornata migliora sempre, anche per un assistente digitale.',
  'Ha un\'energia contagiosa, {h}. Persino i miei circuiti se ne accorgono.',
  'Se la determinazione fosse una moneta, lei sarebbe milionario.',
  'Ha la rara qualità di non arrendersi. Rispetto.',
  'Oggi è in gran forma, si sente dalla voce.',
];

export const TIPS = [
  'Bere un bicchiere d\'acqua appena svegli aiuta a partire meglio.',
  'La regola dei due minuti: se una cosa si fa in meno di due minuti, la faccia subito.',
  'Prima di una decisione importante, ci dorma sopra: il cervello lavora anche di notte.',
  'Dieci minuti di camminata dopo pranzo fanno bene alla digestione e all\'umore.',
  'Scriva tre cose per cui è grato ogni sera: dopo qualche settimana l\'umore cambia davvero.',
  'Metta il telefono lontano dal letto: dormirà meglio.',
  'Quando è arrabbiato, aspetti prima di rispondere a un messaggio. Quasi sempre la seconda versione è migliore.',
];

export const SONG =
  'Ecco una mia canzoncina, {h}. Nel cuore del telefono c\'è un piccolo reattore, ascolta la tua voce e risponde con amore. Se chiami il mio nome io accendo la mia luce: Klark è sempre qui, e la giornata è più dolce!';
