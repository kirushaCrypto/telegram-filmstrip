import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';

import { extractStrip, moveMarker } from './helpers/filmstrip';

import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Button from '../../ui/Button';
import Modal from '../../ui/Modal';

import styles from './Filmstrip.module.scss';

type OwnProps = {
  blobUrl: string;
  onApply: (blob: Blob, signal: AbortSignal) => Promise<void>;
  onClose: NoneToVoidFunction;
};

const Filmstrip = ({ blobUrl, onApply, onClose }: OwnProps) => {
  const lang = useLang();
  const [markers, setMarkers] = useState([100, 500, 900]);
  const [preview, setPreview] = useState<{ url: string; duration: number; blob: Blob; markers: number[] }>();
  const [attempt, setAttempt] = useState(0);
  const [isFailed, setIsFailed] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const applyRef = useRef<AbortController>();

  useEffect(() => () => applyRef.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const { blob, duration } = await extractStrip(blobUrl, markers, signal);
        if (signal.aborted) return;
        setPreview({ blob, duration, markers, url: URL.createObjectURL(blob) });
      } catch {
        if (!signal.aborted) setIsFailed(true);
      }
    }, 85);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [blobUrl, markers, attempt]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url);
  }, [preview]);

  const ready = preview && markers === preview.markers && !isFailed && !isApplying;
  const apply = useLastCallback(async () => {
    if (!ready || !preview || applyRef.current) return;
    const controller = new AbortController();
    applyRef.current = controller;
    setIsApplying(true);
    try {
      await onApply(preview.blob, controller.signal);
    } catch {
      if (controller.signal.aborted) return;
      applyRef.current = undefined;
      setIsApplying(false);
      setIsFailed(true);
    }
  });

  return (
    <Modal isOpen title={lang('Filmstrip')} onClose={onClose} hasCloseButton isSlim>
      {isFailed ? (
        <>
          <p role="alert">{lang('FilmstripError')}</p>
          <Button
            isText
            onClick={() => {
              setIsFailed(false);
              setPreview(undefined);
              setAttempt(attempt + 1);
            }}
          >
            {lang('Retry')}
          </Button>
        </>
      ) : (
        <>
          <div className={styles.stage} aria-busy={!ready}>
            {preview ? (
              <img className={styles.image} src={preview.url} alt={lang('Filmstrip')} />
            ) : lang('Loading')}
          </div>
          {markers.map((value, i) => {
            const seconds = (preview?.duration || 0) * value / 1000;
            const rest = (Math.floor((seconds % 60) * 10) / 10).toFixed(1).padStart(4, '0');
            const time = `${Math.floor(seconds / 60)}:${rest}`;
            return (
              <label key={i} className={styles.row}>
                <span className={styles.number}>{i + 1}</span>
                <input
                  className={styles.slider}
                  type="range"
                  dir="ltr"
                  aria-label={lang('FilmstripFrame', { index: i + 1 })}
                  aria-valuetext={time}
                  min={0}
                  max={999}
                  step={1}
                  value={value}
                  disabled={isApplying || !preview}
                  onInput={(e) => setMarkers(moveMarker(markers, i, Number(e.currentTarget.value)))}
                />
                <span>{time}</span>
              </label>
            );
          })}
          <Button disabled={!ready} noForcedUpperCase onClick={apply}>{lang('FilmstripUse')}</Button>
        </>
      )}
    </Modal>
  );
};

export default memo(Filmstrip);
