import { useSyncExternalStore } from 'react';
import type { Line, LineVar } from '../../src/engine/state.ts';

/**
 * Tiny in-house i18n: the English string is the key, so anything not yet
 * translated still reads as a sentence instead of a dotted key path. Only the
 * second language needs a table.
 */
export const LANGS = [
  { id: 'en', label: 'English' },
  { id: 'it', label: 'Italiano' },
] as const;

export type Lang = (typeof LANGS)[number]['id'];

const KEY = 'piazza:lang';

/** Anything unknown (an old or hand-edited value) falls back to English. */
export function resolveLang(raw: string | null | undefined): Lang {
  return LANGS.some(l => l.id === raw) ? (raw as Lang) : LANGS[0].id;
}

let current: Lang = typeof localStorage === 'undefined'
  ? LANGS[0].id
  : resolveLang(localStorage.getItem(KEY));

const subs = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

export function setLang(id: Lang): void {
  current = resolveLang(id);
  try { localStorage.setItem(KEY, current); } catch { /* private mode, or no DOM */ }
  if (typeof document !== 'undefined') document.documentElement.lang = current;
  for (const f of subs) f();
}

function subscribe(f: () => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}

/** Subscribes the tree to language changes. Called once, at the root. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

/** `t('You owe {c}{n}.', { c: '$', n: 50 })` — `{name}` slots, English fallback. */
export function t(key: string, vars?: Record<string, LineVar>): string {
  const s = current === 'en' ? key : IT[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => fill(vars[k], m)) : s;
}

/** A slot holding a line (or a list of them) is translated in place. */
function fill(v: LineVar | undefined, missing: string): string {
  if (v === undefined) return missing;
  if (Array.isArray(v)) return v.map(l => t(l.key, l.vars)).join(', ');
  if (typeof v === 'object') return t(v.key, v.vars);
  return String(v);
}

/** The server's own sentences arrive like this: unrendered, for us to resolve. */
export function tl(l: Line): string {
  return t(l.key, l.vars);
}

const IT: Record<string, string> = {
  // App
  'Taking a seat…': 'Prendo posto…',
  'Connecting…': 'Connessione…',
  'Reconnecting…': 'Riconnessione…',
  'Watching': 'Stai guardando',

  // Entry
  'Open a table and send the link to whoever is playing.':
    'Apri un tavolo e manda il link a chi gioca.',
  'What should we call you?': 'Come ti chiamiamo?',
  'Board': 'Tabellone',
  '{title} · {min}–{max} players': '{title} · {min}–{max} giocatori',
  'Buy the streets of the city, against two bots or with friends.': 'Compra le vie della città, contro due bot o con gli amici.',
  'Play against bots': 'Gioca contro i bot',
  'Play with friends': 'Gioca con gli amici',
  'Player': 'Giocatore',
  'Joining someone else?': 'Ti unisci a qualcuno?',
  'Room code': 'Codice stanza',
  'Join': 'Entra',
  'Language': 'Lingua',
  'Preferences': 'Preferenze',
  'Switch to the flat board': 'Passa al tabellone piatto',
  'Switch to the 3D table': 'Passa al tavolo 3D',
  'Hide the players': 'Nascondi i giocatori',
  'Show the players': 'Mostra i giocatori',
  'Hide the deeds': 'Nascondi i contratti',
  'Show the deeds': 'Mostra i contratti',
  'Sound on': 'Attiva i suoni',
  'Sound off': 'Disattiva i suoni',
  '3D table': 'Tavolo 3D',
  'Flat board': 'Tabellone piatto',


  // Room
  'Link copied': 'Link copiato',
  'Copy invite link': 'Copia il link di invito',
  'At the table': 'Al tavolo',
  ' · host': ' · host',
  ' · you': ' · tu',
  ' · away': ' · assente',
  'Waiting for players': 'In attesa di giocatori',
  'Your colour': 'Il tuo colore',
  'Colour {c}': 'Colore {c}',
  'Your piece': 'La tua pedina',
  'House rules': 'Regole della casa',
  '{name} sets these.': 'Le imposta {name}.',
  'The host': "L'host",
  'the host': "l'host",
  'Need {n} players to start': 'Servono {n} giocatori per iniziare',
  'Start the game': 'Inizia la partita',
  'Waiting for {name} to start.': 'In attesa che {name} inizi.',

  // House rules — sections
  'Money': 'Denaro',
  'Property and building': 'Proprietà e costruzioni',
  'Jail': 'Prigione',
  'Pace': 'Ritmo',

  // House rules — fields
  'Starting cash': 'Denaro iniziale',
  'Passing GO pays': 'Passare dal VIA paga',
  'Bonus for landing on GO': 'Bonus per fermarsi sul VIA',
  'On top of the usual salary. Set it to the GO payout for the classic "double on GO".':
    'Oltre allo stipendio normale. Impostalo come il pagamento del VIA per il classico "doppio sul VIA".',
  'Snake eyes pays': 'Il doppio uno paga',
  'Collected for rolling a double one. 0 turns it off.':
    'Si incassa tirando un doppio uno. 0 lo disattiva.',
  'Fees pile up on Free Parking': 'Le penali si accumulano sul Parcheggio Gratuito',
  'Taxes and fines go to the middle; whoever lands on Free Parking takes the lot.':
    'Tasse e multe finiscono al centro; chi si ferma sul Parcheggio Gratuito prende tutto.',
  'Free Parking starts at': 'Il Parcheggio Gratuito parte da',
  'Seed money in the pot at the start. Needs the rule above.':
    'Denaro iniziale nel piatto. Richiede la regola qui sopra.',
  'Auction anything declined': 'Metti all’asta ciò che viene rifiutato',
  'Off is the single most common house rule: declined property just stays on the market.':
    'Disattivarla è la regola della casa più diffusa: la proprietà rifiutata resta sul mercato.',
  'One lap before buying': 'Un giro prima di comprare',
  'Nobody can buy until they have been past GO once.':
    'Nessuno compra finché non è passato dal VIA almeno una volta.',
  'Double rent on a full set': 'Affitto doppio con il gruppo completo',
  'Build houses evenly': 'Costruisci le case in modo uniforme',
  'Free build': 'Costruzione libera',
  'Put houses up without holding the whole colour group.':
    'Costruisci case senza possedere tutto il gruppo di colore.',
  'Houses in the bank': 'Case in banca',
  'The classic shortage is 32. Raise it to take the squeeze out.':
    'La scarsità classica è 32. Alzala per togliere la stretta.',
  'Hotels in the bank': 'Alberghi in banca',
  'Mortgage pays (% of price)': 'L’ipoteca paga (% del prezzo)',
  'Interest to lift a mortgage (%)': 'Interesse per riscattare un’ipoteca (%)',
  'Jail fine': 'Multa della prigione',
  'Turns before the fine is forced': 'Turni prima che la multa sia obbligatoria',
  'Collect rent while in jail': 'Incassa gli affitti mentre sei in prigione',
  'Off makes jail a real cost instead of a late-game hiding place.':
    'Disattivarla rende la prigione un costo vero invece di un rifugio di fine partita.',
  'Turn timer (seconds)': 'Timer del turno (secondi)',
  'Auction timer (seconds)': 'Timer dell’asta (secondi)',

  // Actions
  '{name} wins.': '{name} vince.',
  'You owe {c}{n}. Sell buildings, mortgage, or trade to raise it.':
    'Devi {c}{n}. Vendi costruzioni, ipoteca o scambia per raccoglierli.',
  'Offer a trade': 'Proponi uno scambio',
  'Give up': 'Arrenditi',
  'You are in jail. Roll a double to get out.':
    'Sei in prigione. Tira un doppio per uscire.',
  'Roll': 'Tira',
  'Pay {c}{n}': 'Paga {c}{n}',
  'Use a jail card': 'Usa una carta uscita',
  'You are {c}{n} short. Mortgage or trade to raise it, or send it to auction.':
    'Ti mancano {c}{n}. Ipoteca o scambia per trovarli, oppure mandala all’asta.',
  'Buy for {c}{n}': 'Compra per {c}{n}',
  'Send to auction': 'Manda all’asta',
  'Leave it': 'Lasciala',
  'End turn': 'Fine turno',
  'Trade offers': 'Offerte di scambio',
  'Your deeds': 'I tuoi contratti',
  'Nothing yet. Land on a property to buy it.':
    'Ancora niente. Fermati su una proprietà per comprarla.',
  ' · hotel': ' · albergo',
  ' · {n}h': ' · {n} case',
  ' · mortgaged': ' · ipotecata',
  'Show the deed': 'Mostra il contratto',
  'Build': 'Costruisci',
  'Sell a building': 'Vendi una costruzione',
  'Lift': 'Riscatta',
  'Mortgage': 'Ipoteca',

  // Auction
  '{name} is up for auction': '{name} va all’asta',
  'No bids yet': 'Nessuna offerta',
  '{name} leads': '{name} è in testa',
  'All in ({c}{n})': 'Tutto ({c}{n})',
  'Your bid': 'La tua offerta',
  'Bid': 'Offri',
  'Pass': 'Passa',
  'You passed on this one.': 'Hai passato su questa.',
  'You are the high bidder.': 'Sei tu il miglior offerente.',
  'You cannot cover the current bid.': 'Non puoi coprire l’offerta attuale.',
  'Watching the auction.': 'Stai guardando l’asta.',

  // Cards
  'Surprise': 'Sorpresa',
  'Town Fund': 'Cassa comune',

  // Dice
  'Die showing {n}': 'Dado su {n}',

  // Deed card
  'Rent': 'Affitto',
  'With {n} house': 'Con {n} casa',
  'With {n} houses': 'Con {n} case',
  'With hotel': 'Con albergo',
  'House cost': 'Costo della casa',
  '{n} station': '{n} stazione',
  '{n} stations': '{n} stazioni',
  '{n} utility': '{n} società',
  '{n} utilities': '{n} società',
  '{n}× dice': '{n}× i dadi',
  'Price {c}{n}': 'Prezzo {c}{n}',

  // Pay banner
  ' pays ': ' paga ',
  'rent': 'l’affitto',
  'tax': 'le tasse',
  'to the bank': 'alla banca',
  '{what} to': '{what} a',

  // Player rail
  'out of the game': 'fuori dal gioco',
  'in jail': 'in prigione',
  '{n} jail card': '{n} carta uscita',
  '{n} jail cards': '{n} carte uscita',
  'away': 'assente',
  ' (you)': ' (tu)',

  // Property info
  'A hotel stands here.': 'Qui c’è un albergo.',
  '{n} house stands here.': 'Qui c’è {n} casa.',
  '{n} houses stand here.': 'Qui ci sono {n} case.',
  'Nothing built yet.': 'Ancora niente di costruito.',
  'Unowned. Land on it to buy it.': 'Senza proprietario. Fermati sopra per comprarla.',
  'Owned by': 'Di proprietà di',
  'Mortgaged — it collects no rent until the mortgage is lifted.':
    'Ipotecata — non incassa affitti finché l’ipoteca non è riscattata.',
  'Building costs {c}{n} a house. Selling one returns {c}{back}.':
    'Costruire costa {c}{n} a casa. Venderne una rende {c}{back}.',
  'Rent is the dice roll multiplied, not a fixed amount.':
    'L’affitto è il tiro dei dadi moltiplicato, non una cifra fissa.',
  'Close': 'Chiudi',

  // Trade
  'Sell its buildings first': 'Vendi prima le sue costruzioni',
  'Sell the buildings in the {group} group first':
    'Vendi prima le costruzioni del gruppo {group}',
  'nothing': 'niente',
  'No property yet': 'Ancora nessuna proprietà',
  'Get out of jail cards': 'Carte uscita dalla prigione',
  'Trading with': 'Scambio con',
  'You give': 'Tu dai',
  '{name} gives': '{name} dà',
  'They': 'Loro',
  'You give {give} and get {want}.': 'Tu dai {give} e ricevi {want}.',
  '{label} cash': 'Denaro: {label}',
  'Cancel': 'Annulla',
  'Send offer': 'Invia offerta',

  // Offer
  'You offered {name}': 'Hai proposto a {name}',
  '{name} offers you': '{name} ti propone',
  '{from} offers {to}': '{from} propone a {to}',
  'Show properties': 'Mostra le proprietà',
  'Hide properties': 'Nascondi le proprietà',
  'Just visiting': 'Solo in visita',
  'Counter': 'Controproponi',
  'Counter offer': 'Controproposta',
  '{name} counters with a new offer to {to}.': '{name} fa una controproposta a {to}.',
  'That counter-offer does not answer an offer made to you.':
    'Quella controproposta non risponde a un’offerta fatta a te.',
  'owes {c}{n}': 'deve {c}{n}',
  '{name} pays {c}{n} and still owes {c}{left}.': '{name} paga {c}{n} e deve ancora {c}{left}.',
  'Build before rolling': 'Costruisci prima di tirare',
  'Anyone can put up houses at the start of a turn, before the dice are thrown.':
    'Chiunque può costruire all’inizio di un turno, prima di tirare i dadi.',
  '{name} — click for the deed': '{name} — clicca per il contratto',
  'Hotel': 'Albergo',
  '{n} house': '{n} casa',
  '{n} houses': '{n} case',
  'You get': 'Tu ricevi',
  'Accept': 'Accetta',
  'Withdraw': 'Ritira',
  'Decline': 'Rifiuta',

  // Log
  'Recent': 'Ultime mosse',

  // Turn clock
  '{name} is up': 'Tocca a {name}',
  '{n}s': '{n}s',
  '+1 min': '+1 min',
  'Add a minute': 'Aggiungi un minuto',

  // Game over
  'Game over': 'Partita finita',
  '{name} takes it': 'Vince {name}',
  'Final standings': 'Classifica finale',
  'Rematch': 'Rivincita',
  'Waiting for {name} to call a rematch.': 'In attesa che {name} indica la rivincita.',
  'Out': 'Fuori',
  'Close the board': 'Chiudi il tabellone',

  // Chat
  'Table talk': 'Chiacchiere al tavolo',
  'Say something…': 'Scrivi qualcosa…',
  'Send': 'Invia',
  'Nothing said yet.': 'Ancora nessun messaggio.',

  // --- Game log, as sent by the server ---
  'The game begins.': 'La partita comincia.',
  '{name} rolls {a} and {b}.': '{name} tira {a} e {b}.',
  '{name} rolls snake eyes and collects {c}{n}.':
    '{name} fa doppio uno e incassa {c}{n}.',
  '{name} passes GO and collects {c}{n}.': '{name} passa dal VIA e incassa {c}{n}.',
  '{name} reaches GO and collects {c}{n}.': '{name} arriva sul VIA e incassa {c}{n}.',
  '{name} lands exactly on GO for a bonus.': '{name} si ferma esattamente sul VIA e prende il bonus.',
  '{name} lands on {space}.': '{name} si ferma su {space}.',
  '{name} goes to jail.': '{name} va in prigione.',
  '{name} stays in jail.': '{name} resta in prigione.',
  '{name} rolls doubles and leaves jail.': '{name} fa doppio ed esce di prigione.',
  '{name} pays the fine after {n} turns and leaves jail.':
    '{name} paga la multa dopo {n} turni ed esce di prigione.',
  '{name} pays {c}{n} to leave jail.': '{name} paga {c}{n} per uscire di prigione.',
  '{name} uses a get out of jail card.': '{name} usa una carta uscita dalla prigione.',
  '{name} draws: {text}': '{name} pesca: {text}',
  '{name} pays {c}{n}.': '{name} paga {c}{n}.',
  '{name} pays {c}{n} to {to}.': '{name} paga {c}{n} a {to}.',
  '{name} owes {c}{n} and must raise the cash.':
    '{name} deve {c}{n} e li deve trovare.',
  '{name} settles a debt of {c}{n}.': '{name} salda un debito di {c}{n}.',
  '{name} collects the {c}{n} pot.': '{name} incassa il piatto da {c}{n}.',
  '{name} is in jail and collects no rent.': '{name} è in prigione e non incassa affitti.',
  '{name} has not been round the board yet, so {space} stays on the market.':
    '{name} non ha ancora fatto un giro, quindi {space} resta sul mercato.',
  '{name} buys {space} for {c}{n}.': '{name} compra {space} per {c}{n}.',
  '{name} declines {space}.': '{name} rifiuta {space}.',
  '{space} goes to auction.': '{space} va all’asta.',
  '{name} bids {c}{n}.': '{name} offre {c}{n}.',
  '{name} passes.': '{name} passa.',
  '{name} wins {space} for {c}{n}.': '{name} si aggiudica {space} per {c}{n}.',
  'Nobody bids on {space}.': 'Nessuno offre per {space}.',
  '{name} builds a hotel on {space}.': '{name} costruisce un albergo su {space}.',
  '{name} builds on {space}, now {n} house(s).': '{name} costruisce su {space}: ora {n} case.',
  '{name} sells a building on {space}.': '{name} vende una costruzione su {space}.',
  '{name} mortgages {space} for {c}{n}.': '{name} ipoteca {space} per {c}{n}.',
  '{name} lifts the mortgage on {space} for {c}{n}.':
    '{name} riscatta l’ipoteca su {space} per {c}{n}.',
  '{name} offers a trade to {to}.': '{name} propone uno scambio a {to}.',
  '{name} withdraws or rejects a trade offer.': '{name} ritira o rifiuta un’offerta di scambio.',
  '{name} trades {give} to {to} for {want}.': '{name} dà {give} a {to} in cambio di {want}.',
  '{name} is bankrupt.': '{name} è in bancarotta.',
  '{name} is bankrupt, and {heir} takes everything.':
    '{name} è in bancarotta e {heir} si prende tutto.',
  'Auto-play failed: {why}': 'Mossa automatica fallita: {why}',
  '{name} gets another minute.': '{name} ha un minuto in più.',
  'The auction gets another minute.': 'L’asta ha un minuto in più.',

  // --- Refusals, shown as a toast ---
  'Not your turn.': 'Non è il tuo turno.',
  'The game is over.': 'La partita è finita.',
  'Bankrupt players cannot act.': 'Chi è in bancarotta non può giocare.',
  'No such player.': 'Giocatore inesistente.',
  'You cannot roll right now.': 'Non puoi tirare adesso.',
  'You cannot end your turn right now.': 'Non puoi chiudere il turno adesso.',
  'Nothing is for sale right now.': 'Non c’è niente in vendita adesso.',
  'That space cannot be bought.': 'Quella casella non si può comprare.',
  'You cannot afford it.': 'Non te lo puoi permettere.',
  'No auction is running.': 'Non c’è nessuna asta in corso.',
  'You passed on this auction.': 'Hai passato su questa asta.',
  'You already passed.': 'Hai già passato.',
  'Your bid must be a whole number above the current bid.':
    'L’offerta deve essere un numero intero sopra l’offerta attuale.',
  'You cannot bid more than your cash.': 'Non puoi offrire più di quanto hai.',
  'You cannot build right now.': 'Non puoi costruire adesso.',
  'You can only build on colour properties.': 'Puoi costruire solo sulle proprietà colorate.',
  'You do not own that property.': 'Quella proprietà non è tua.',
  'You need the whole colour group first.': 'Ti serve prima tutto il gruppo di colore.',
  'You cannot build while a property in the group is mortgaged.':
    'Non puoi costruire se una proprietà del gruppo è ipotecata.',
  'That property already has a hotel.': 'Quella proprietà ha già un albergo.',
  'Even build rule: build on the least developed property in the group first.':
    'Costruzione uniforme: costruisci prima sulla proprietà meno sviluppata del gruppo.',
  'Even build rule: sell from the most developed property in the group first.':
    'Costruzione uniforme: vendi prima dalla proprietà più sviluppata del gruppo.',
  'No hotels left in the supply.': 'Non ci sono più alberghi in banca.',
  'No houses left in the supply.': 'Non ci sono più case in banca.',
  'You cannot afford that house.': 'Non ti puoi permettere quella casa.',
  'Nothing to sell there.': 'Lì non c’è niente da vendere.',
  'There are no buildings there.': 'Lì non ci sono costruzioni.',
  'Not enough houses in the supply to break the hotel.':
    'Non ci sono abbastanza case in banca per sciogliere l’albergo.',
  'You are not in jail.': 'Non sei in prigione.',
  'You cannot do that right now.': 'Non puoi farlo adesso.',
  'You cannot afford the fine.': 'Non ti puoi permettere la multa.',
  'You have no get out of jail card.': 'Non hai carte uscita dalla prigione.',
  'That space cannot be mortgaged.': 'Quella casella non si può ipotecare.',
  'That property is already mortgaged.': 'Quella proprietà è già ipotecata.',
  'Sell the buildings on it first.': 'Vendi prima le sue costruzioni.',
  'Sell the buildings elsewhere in the group first.':
    'Vendi prima le costruzioni altrove nel gruppo.',
  'That space is not mortgageable.': 'Quella casella non è ipotecabile.',
  'That property is not mortgaged.': 'Quella proprietà non è ipotecata.',
  'You cannot afford the {c}{n} to lift the mortgage.':
    'Non hai i {c}{n} per riscattare l’ipoteca.',
  'You cannot trade with yourself.': 'Non puoi scambiare con te stesso.',
  'That player is out of the game.': 'Quel giocatore è fuori dal gioco.',
  'A space appears twice in the offer.': 'Una casella compare due volte nell’offerta.',
  'Cash offers must be whole positive amounts.':
    'Le offerte in denaro devono essere numeri interi positivi.',
  '{who} does not have that much cash.': '{who} non ha tutti quei soldi.',
  'Invalid jail card count.': 'Numero di carte uscita non valido.',
  '{who} does not have that many jail cards.': '{who} non ha tutte quelle carte uscita.',
  'That space cannot be traded.': 'Quella casella non si può scambiare.',
  '{who} does not own {space}.': '{space} non è di {who}.',
  'Sell the buildings on {space} first.': 'Vendi prima le costruzioni su {space}.',
  'No such trade offer.': 'Offerta di scambio inesistente.',
  'That offer is not addressed to you.': 'Quell’offerta non è per te.',
  'That offer is not yours.': 'Quell’offerta non è tua.',
  'You can only declare bankruptcy when you owe money you cannot pay.':
    'Puoi dichiarare bancarotta solo se devi soldi che non puoi pagare.',
  'Unhandled action: {type}': 'Azione non gestita: {type}',
  'That move was refused.': 'Mossa rifiutata.',
  'The game has not started.': 'La partita non è iniziata.',
  'The game has already started.': 'La partita è già iniziata.',
  'The game is still going.': 'La partita è ancora in corso.',
  'Only the host can start the game.': 'Solo l’host può iniziare la partita.',
  'Only the host can start a rematch.': 'Solo l’host può indire la rivincita.',
  'Only the host can add time.': 'Solo l’host può aggiungere tempo.',
  'Nothing is on the clock.': 'Non c’è nessun cronometro in corso.',
  'Only the host can change the settings.': 'Solo l’host può cambiare le impostazioni.',
  'You need at least {n} players.': 'Servono almeno {n} giocatori.',
  'No such seat.': 'Posto inesistente.',
  'That is not a colour you can pick.': 'Quello non è un colore selezionabile.',
  'Someone already has that colour.': 'Quel colore è già di qualcun altro.',
  'That is not a piece on this board.': 'Quella pedina non è su questo tabellone.',
  'Someone already has that piece.': 'Quella pedina è già di qualcun altro.',
  'Invalid settings.': 'Impostazioni non valide.',
  '{key} cannot be changed here.': '{key} non si può cambiare qui.',
  'One of those values is not allowed.': 'Uno di quei valori non è ammesso.',
  'Say something first.': 'Scrivi prima qualcosa.',
  'No such room.': 'Stanza inesistente.',
  'That room is full.': 'La stanza è piena.',
  'Join a room first.': 'Entra prima in una stanza.',
  'You are watching this game.': 'Stai solo guardando questa partita.',
  'Could not read that message.': 'Messaggio illeggibile.',
  'Unknown message.': 'Messaggio sconosciuto.',
};
