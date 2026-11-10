import { Component } from 'react'
import StatusPage from '../StatusPage'

export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('Marketing page error:', error)
  }

  render() {
    if (this.state.failed) {
      return <StatusPage status={500} />
    }
    return this.props.children
  }
}
