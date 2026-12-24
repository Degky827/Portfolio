/**
 * ScrollDrivenEffects
 * Provides a 3D perspective stage for spherical section transitions while preserving native scroll.
 */
export default function ScrollDrivenEffects({ children }) {
  return (
    <div
      className="relative w-full"
      style={{ perspective: '1100px', perspectiveOrigin: '50% 50%' }}
    >
      {children}
    </div>
  )
}
