export interface ComicCallout {
  id: number;
  big: string;
  sub?: string;
  tone: 'safe' | 'greed' | 'danger' | 'cool' | 'gold' | 'party' | 'boom';
}

interface ComicOverlayProps {
  heatLevel: 0 | 1 | 2;
  suspenseActive: boolean;
  callout: ComicCallout | null;
}

export function ComicOverlay({ heatLevel, suspenseActive, callout }: ComicOverlayProps) {
  const showRays = heatLevel >= 1 || suspenseActive;
  const showSpeedlines = heatLevel === 2 || suspenseActive;

  return (
    <>
      {/* Rotating Festival Sunburst Rays */}
      {showRays && (
        <div
          className={`festival-sunburst ${heatLevel === 2 || suspenseActive ? 'fever' : ''}`}
          aria-hidden="true"
        />
      )}

      {/* Manga Radial Speedlines on FEVER or High-Danger Anticipation */}
      {showSpeedlines && (
        <div
          className={`manga-speedlines ${suspenseActive ? 'intense' : ''}`}
          aria-hidden="true"
        />
      )}

      {/* FEVER Crimson Corner Flame Vignette */}
      {heatLevel === 2 && <div className="fever-vignette" aria-hidden="true" />}

      {/* Kinetic Persona/Taiko Manga Callout Stamp */}
      {callout && (
        <div
          key={callout.id}
          className={`comic-callout tone-${callout.tone}`}
          aria-live="assertive"
        >
          <div className="comic-callout-burst" aria-hidden="true" />
          <div className="comic-callout-big">{callout.big}</div>
          {callout.sub && <div className="comic-callout-sub">{callout.sub}</div>}
        </div>
      )}
    </>
  );
}
