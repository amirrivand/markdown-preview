import brandLogo from '../assets/brand-logo.png';

/** Shared app monogram from the packaged brand icon. */
export function BrandMark() {
  return (
    <img
      className="brand-mark"
      src={brandLogo}
      width={32}
      height={32}
      alt="Locale MarkDown logo"
      decoding="async"
      draggable={false}
    />
  );
}
