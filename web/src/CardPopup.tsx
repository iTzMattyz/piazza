import { t } from './i18n.ts';

export function CardPopup({ deck, text }: { deck: string; text: string }) {
  return (
    <div className="scrim">
      <div className="card-pop">
        <div className="deck">{deck === 'chance' ? t('Surprise') : t('Town Fund')}</div>
        <p>{text}</p>
      </div>
    </div>
  );
}
