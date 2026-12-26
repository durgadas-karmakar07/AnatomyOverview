// Draws a laid out diagram (see layoutPage) on the screen and on the study sheet.
const FONTS = { sans: 'var(--font-sans)', serif: 'var(--font-serif)', italic: 'var(--font-serif)' }

export default function DiagramPage({ layout, url, colours, title, className }) {
  const { page, picture, shapes } = layout
  return (
    <svg
      role="img"
      aria-label={`Diagram: ${title}`}
      viewBox={`0 0 ${page.width} ${page.height}`}
      className={className}
    >
      <image href={url} {...picture} preserveAspectRatio="none" />
      {shapes.map((shape, i) => {
        if (shape.kind === 'line') {
          return (
            <polyline
              key={i}
              points={shape.points.join(' ')}
              fill="none"
              stroke={colours.line}
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
          )
        }
        if (shape.kind === 'dot') {
          return <circle key={i} cx={shape.x} cy={shape.y} r={shape.r} fill={colours.accent} />
        }
        return (
          <text
            key={i}
            x={shape.x}
            y={shape.y}
            fontSize={shape.size}
            fontStyle={shape.look === 'italic' ? 'italic' : undefined}
            fontWeight={shape.look === 'serif' || shape.strong ? 500 : undefined}
            textAnchor={shape.align}
            fill={shape.soft ? colours.soft : colours.ink}
            style={{ fontFamily: FONTS[shape.look] }}
          >
            {shape.text}
          </text>
        )
      })}
    </svg>
  )
}
