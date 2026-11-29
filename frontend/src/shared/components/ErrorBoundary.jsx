import { Component } from 'react'
import { useLocation } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    // If WebGL fails, don't crash whole application with "Something went wrong"
    const msg = error?.message || ''
    if (msg.includes('WebGL') || msg.includes('webgl') || msg.includes('context') || msg.includes('THREE')) {
      console.warn('[ErrorBoundary] Suppressed WebGL crash:', msg)
      return { hasError: false, error: null }
    }
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo)
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null })
    this.props.onReload ? this.props.onReload() : window.location.reload()
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      const { pageName } = this.props
      const title = pageName ? `${pageName} page is unavailable` : 'Something went wrong'
      const description = pageName
        ? `A problem occurred while loading the ${pageName} page. You can retry it or continue using the other pages.`
        : 'An unexpected error occurred. Please reload the application.'

      return (
        <div className="min-h-[400px] flex items-center justify-center p-8">
          <div className="text-center max-w-md">
            <div className="w-20 h-20 mx-auto mb-6 bg-red-100 dark:bg-red-900/20 rounded-full flex items-center justify-center">
              <span className="text-4xl">!</span>
            </div>
            <h2 className="text-2xl font-bold mb-4" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h2>
            <p className="mb-6" style={{ color: 'var(--text-primary)' }}>
              {description}
            </p>
            {this.state.error?.message && (
              <p className="mb-6 text-sm opacity-70 break-words" style={{ color: 'var(--text-primary)' }}>
                {this.state.error.message}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-white font-bold rounded-full hover:opacity-90 transition-opacity"
              >
                <RefreshCw size={18} />
                Try Again
              </button>
              <button
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-6 py-3 border font-bold rounded-full hover:opacity-80 transition-opacity"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export function PageErrorBoundary({ pageName, children }) {
  const { pathname } = useLocation()

  return (
    <ErrorBoundary key={pathname} pageName={pageName}>
      {children}
    </ErrorBoundary>
  )
}
