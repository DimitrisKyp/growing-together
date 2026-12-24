const PIECES = 60;
const COLOURS = ["#7a3e9d", "#f2b84b", "#e0567a", "#3f9d8f", "#5b7fd1"];

// Only decoration, so screen readers skip it and it never takes a tap. Everything is worked out from the index: random
// numbers would be different on the server and in the browser. Whoever asked for less motion gets none (globals.css).
export function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {Array.from({ length: PIECES }, (_, index) => (
        <span
          key={index}
          className="confetti"
          style={{
            left: `${(index * 37) % 100}%`,
            width: `${6 + (index % 4) * 2}px`,
            backgroundColor: COLOURS[index % COLOURS.length],
            animationDelay: `${((index * 53) % 100) / 60}s`,
            animationDuration: `${2.5 + ((index * 29) % 100) / 50}s`,
          }}
        />
      ))}
    </div>
  );
}
