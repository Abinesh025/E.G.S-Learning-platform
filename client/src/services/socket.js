import { io } from 'socket.io-client'
import toast from 'react-hot-toast'
import { API_BASE_URL } from './api'

let socket = null

export const getSocket = (token) => {
  if (!socket) {
    const socketUrl = API_BASE_URL || '/'

    socket = io(socketUrl, {
      auth: { token },
      autoConnect: true,
    })

    socket.on('disconnect', () => {
      toast.error('Connection lost', { id: 'socket-disconnect' })
    })
    socket.on('connect_error', () => {
      toast.error('Connection error', { id: 'socket-error' })
    })
  }
  return socket
}

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect()
    socket = null
  }
}
