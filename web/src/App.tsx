import { lazy, Suspense, useState } from 'react';
import type { RoomView } from '../../src/server/protocol.ts';
import { useRoom } from './net.ts';
import { Entry, Prefs, Room } from './Lobby.tsx';
import { t, useLang } from './i18n.ts';
import { Board } from './Board.tsx';
/**
 * The 3D board and the whole of three come down on their own, the first time
 * somebody actually looks at the table. The lobby, and anyone playing on the
 * flat board, never pay for it.
 */
const Board3D = lazy(() => import('./Board3D.tsx').then(m => ({ default: m.Board3D })));
import { setView, storedView, webglAvailable, type ViewId } from './view.ts';
import { CentreStage, TurnClock } from './CentreStage.tsx';
import { drawsBadDice } from './dice.ts';
import { Actions, Holdings } from './Actions.tsx';
import { PlayerRail } from './PlayerRail.tsx';
import { Chat } from './Chat.tsx';
import { LogRail } from './LogRail.tsx';
import { GameOver } from './GameOver.tsx';
import { CardPopup } from './CardPopup.tsx';
import { PayBanner } from './PayBanner.tsx';
import { PropertyInfo } from './PropertyInfo.tsx';
import { AuctionOverlay } from './AuctionOverlay.tsx';
import { TradeDialog } from './Trade.tsx';

type Trade = NonNullable<RoomView['state']>['trades'][number];

/**
 * The bar across the top of the table: what you are playing and which room it
 * is on the left, the three local tastes on the right. It exists so the
 * preferences have somewhere to live that is not floating over the deeds.
 */
function TopBar(
  { room, view, onView, watching }:
  { room?: RoomView; view: ViewId; onView: (v: ViewId) => void; watching?: boolean },
) {
  return (
    <div className="topbar">
      <span className="board-name">{room ? room.config.rules.board_title : 'Piazza'}</span>
      {room && <span className="code">{room.code}</span>}
      <span className="spacer" />
      {watching && <span className="watching" role="status">{t('Watching')}</span>}
      <Prefs view={view} onView={onView} />
    </div>
  );
}

export function App() {
  useLang(); // one subscription at the root: a flag click re-renders everything
  const params = new URLSearchParams(location.search);
  const [code, setCode] = useState<string | null>(params.get('room'));
  const [name, setName] = useState(localStorage.getItem('piazza:name') ?? '');
  const net = useRoom(code, name);
  // A machine with no WebGL never gets offered the table, whatever it last chose.
  const [view, setViewState] = useState<ViewId>(() => (webglAvailable() ? storedView() : 'flat'));
  const pickView = (v: ViewId) => { setView(v); setViewState(v); };

  const enter = (c: string, n: string) => {
    setName(n);
    setCode(c);
    history.replaceState(null, '', `/?room=${c}`);
  };

  if (!code || !name) {
    return <><TopBar view={view} onView={pickView} /><Entry onEnter={enter} /></>;
  }

  const { room, error, connected } = net;
  if (!room) {
    return (
      <>
        <TopBar view={view} onView={pickView} />
        <div className="entry">
          <h1>Piazza</h1>
          <p>{connected ? t('Taking a seat…') : t('Connecting…')}</p>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar room={room} view={view} onView={pickView}
              watching={room.started && net.seat === null} />
      {error && <div className="toast" role="alert">{error}</div>}
      {!connected && <div className="offline">{t('Reconnecting…')}</div>}
      {room.started
        ? <Game room={room} net={net} view={view} onFallback={() => pickView('flat')} />
        : <Room room={room} seat={net.seat}
                onClaim={net.claim} onSettings={net.settings} onStart={net.start} />}
    </>
  );
}

function Game(
  { room, net, view, onFallback }:
  {
    room: RoomView; net: ReturnType<typeof useRoom>;
    view: ViewId;
    /** Called when the scene refuses to build, so the flat board takes over. */
    onFallback: () => void;
  },
) {
  // true for a fresh offer, or the offer being countered.
  const [trading, setTrading] = useState<boolean | Trade>(false);
  const [inspecting, setInspecting] = useState<number | null>(null);
  // Both rails open on a desktop; on a narrow screen they would cover the board,
  // so they start out of the way and the tabs bring them back.
  const [rails, setRails] = useState(() => {
    const room2 = typeof window !== 'undefined' && window.innerWidth > 1088;
    return { left: room2, right: room2 };
  });
  const { seat, act, busy, tokenAt, floaters, cardPop, rollSeq, diceShown, pay, deadlineAt } = net;
  const state = room.state!;
  const phase = state.phase;

  // Whoever the clock is actually pointing at: in debt it is the debtor, not
  // the player whose turn it nominally is. An auction draws its own clock.
  const onClock = phase.kind === 'debt' ? phase.debtor
    : phase.kind === 'auction' || phase.kind === 'over' ? null
    : state.current;

  const centre = (
    <CentreStage dice={diceShown ?? state.lastRoll} spin={rollSeq}
                 dice3d={view === '3d'}
                 badDice={drawsBadDice(seat === null ? null : state.players[seat]?.name)}>
      <>
        {deadlineAt !== null && onClock !== null && !busy && (
          <TurnClock deadlineAt={deadlineAt}
                     full={room.config.rules.turn_timer_seconds * 1000}
                     name={state.players[onClock]!.name}
                     onExtend={seat === room.host ? net.extend : undefined} />
        )}
        {pay && <PayBanner room={room} pay={pay} />}
        <Actions room={room} seat={seat} busy={busy} act={act}
                 onTrade={() => setTrading(true)} />
      </>
    </CentreStage>
  );

  const hidden = `${rails.left ? '' : ' hide-left'}${rails.right ? '' : ' hide-right'}`;

  return (
    <div className={`game${hidden}`}>
      {/* The table is the page: one layer, behind everything, running to every
          edge. The rails float on it rather than boxing it in. */}
      <div className="stage">
        {view === '3d'
          ? <Suspense fallback={<Board room={room} tokenAt={tokenAt} onOpen={setInspecting}>{centre}</Board>}>
              <Board3D room={room} tokenAt={tokenAt} seat={seat} onOpen={setInspecting}
                       sceneRef={net.sceneRef} onUnavailable={onFallback}>
                {centre}
              </Board3D>
            </Suspense>
          : <Board room={room} tokenAt={tokenAt} onOpen={setInspecting}>{centre}</Board>}
      </div>

      <div className="rail rail-left">
        <PlayerRail room={room} seat={seat} floaters={floaters} onOpen={setInspecting} />
        <Chat room={room} seat={seat} onSay={net.say} />
      </div>

      <div className="rail rail-right">
        <Holdings room={room} seat={seat} act={act}
                  onTrade={() => setTrading(true)} onCounter={setTrading}
                  onOpen={setInspecting} />
        <LogRail log={room.log} />
      </div>

      <button className="rail-tab tab-left" aria-pressed={rails.left}
              title={rails.left ? t('Hide the players') : t('Show the players')}
              aria-label={rails.left ? t('Hide the players') : t('Show the players')}
              onClick={() => setRails(r => ({ ...r, left: !r.left }))}>
        {rails.left ? '‹' : '›'}
      </button>
      <button className="rail-tab tab-right" aria-pressed={rails.right}
              title={rails.right ? t('Hide the deeds') : t('Show the deeds')}
              aria-label={rails.right ? t('Hide the deeds') : t('Show the deeds')}
              onClick={() => setRails(r => ({ ...r, right: !r.right }))}>
        {rails.right ? '›' : '‹'}
      </button>

      {cardPop && <CardPopup deck={cardPop.deck} text={cardPop.text} />}
      {inspecting !== null && (
        <PropertyInfo room={room} index={inspecting} onClose={() => setInspecting(null)} />
      )}
      {phase.kind === 'auction' && !busy && (
        <AuctionOverlay room={room} seat={seat} phase={phase} act={act}
                        deadlineAt={deadlineAt} />
      )}
      {trading !== false && seat !== null && (
        <TradeDialog room={room} seat={seat} act={act} onClose={() => setTrading(false)}
                     counter={trading === true ? undefined : trading} />
      )}
      {phase.kind === 'over' && !busy && (
        <GameOver room={room} seat={seat} winner={phase.winner} onRematch={net.rematch} />
      )}
    </div>
  );
}
