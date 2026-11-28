import { Component } from 'react'

/**
 * WebGLErrorBoundary
 * Catches WebGL context creation failures, WebGL context lost errors,
 * and memory exhaustion without crashing the whole application or showing
 * "Something went wrong". Gracefully shows fallback or renders clean UI.
 */
export default class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.warn('[WebGLErrorBoundary] WebGL rendering error prevented full crash:', error?.message || error)
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback !== undefined) {
        return this.props.fallback
      }
      return (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center select-none opacity-80">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center font-mono font-bold text-lg mb-2">
            3D
          </div>
          <p className="text-xs text-slate-400 font-medium max-w-xs">
            Interactive view paused. High-performance 2D view active.
          </p>
        </div>
      )
    }

    return this.props.children
  }
}
