// Decorative ink contours. These paths do not encode records or analytics.
const contours = Array.from({ length: 27 }, (_, i) => {
  const radius = 19 + i * 9.9;
  const points = Array.from({ length: 120 }, (_, j) => {
    const a = j * Math.PI / 60;
    const shape = radius * (1 + .17 * Math.sin(3 * a + .5 + i * .024) + .095 * Math.cos(2 * a - .9) + .045 * Math.sin(5 * a + i * .08));
    const x = 320 + Math.cos(a - .28) * shape * 1.13 + i * .36;
    const y = 270 + Math.sin(a - .28) * shape * .72 - i * .4;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return `M ${points.join(' L ')} Z`;
});

export default function FieldArtwork() {
  return (
    <svg className="field-artwork" viewBox="0 0 680 530" fill="none" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path className="field-guide" d="M45 270h590M320 35v460M24 60h35m-17-17v35M620 470h35m-17-17v35" />
      <g stroke="currentColor" vectorEffect="non-scaling-stroke">
        {contours.map((path, index) => <path key={index} d={path} strokeWidth={index % 6 === 0 ? 1.6 : .95} opacity={index % 6 === 0 ? .92 : .66} />)}
      </g>
      <circle cx="320" cy="270" r="3.5" fill="currentColor" />
    </svg>
  );
}
