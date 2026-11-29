import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// Mantine uses matchMedia for color scheme detection; jsdom does not implement it.
if (!window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

// jsdom does not implement ResizeObserver; Mantine (ScrollArea, AppShell, Combobox, etc.) needs it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (!('ResizeObserver' in window)) {
  window.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
}

// jsdom does not implement IntersectionObserver either.
if (!('IntersectionObserver' in window)) {
  class IntersectionObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  }
  window.IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver
}

// jsdom does not implement MediaStream / MediaStreamTrack; the barcode scanner
// and camera-related components need them.
class MediaStreamTrackStub {
  kind = 'video'
  stop() {}
  getSettings() {
    return { deviceId: 'cam1' }
  }
  getCapabilities() {
    return {} as MediaTrackCapabilities
  }
  applyConstraints() {
    return Promise.resolve()
  }
}
class MediaStreamStub {
  private tracks: MediaStreamTrackStub[]
  constructor(tracks: MediaStreamTrackStub[] = []) {
    this.tracks = tracks
  }
  getTracks() {
    return this.tracks
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video')
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio')
  }
}
if (!('MediaStream' in window)) {
  ;(window as unknown as { MediaStream: typeof MediaStreamStub }).MediaStream = MediaStreamStub
  ;(globalThis as unknown as { MediaStream: typeof MediaStreamStub }).MediaStream = MediaStreamStub
}
if (!('MediaStreamTrack' in window)) {
  ;(window as unknown as { MediaStreamTrack: typeof MediaStreamTrackStub }).MediaStreamTrack =
    MediaStreamTrackStub
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
