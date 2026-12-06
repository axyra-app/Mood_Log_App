import moodLogLogo from '../assets/Logo_Mood_log_app.png';

/** The original Mood Log app logo, separate from the editorial artwork. */
export default function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <img src={moodLogLogo} className="shrink-0 rounded-md object-contain" width={size} height={size}
      style={{ width: size, height: size }} alt="" aria-hidden="true" />
  );
}
