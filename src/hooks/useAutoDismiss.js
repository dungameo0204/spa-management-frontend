import { useEffect } from 'react'

export function useAutoDismiss(message, type, setMessage, delayMs = 3500) {
  useEffect(() => {
    if (!message || type === 'error') return
    const timer = setTimeout(() => setMessage(''), delayMs)
    return () => clearTimeout(timer)
  }, [message, type, setMessage, delayMs])
}
