'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import type { FlightRouterState } from '../../shared/lib/app-router-types'

const ANNOUNCER_TYPE = 'next-route-announcer'
const ANNOUNCER_ID = '__next-route-announcer__'

function getAnnouncerNode() {
  const existingAnnouncer = document.getElementsByName(ANNOUNCER_TYPE)[0]
  if (existingAnnouncer?.shadowRoot?.childNodes[0]) {
    return existingAnnouncer.shadowRoot.childNodes[0] as HTMLElement
  } else {
    const container = document.createElement(ANNOUNCER_TYPE)
    container.style.cssText = 'position:absolute'
    const announcer = document.createElement('div')
    announcer.ariaLive = 'assertive'
    announcer.id = ANNOUNCER_ID
    announcer.role = 'alert'
    announcer.style.cssText =
      'position:absolute;border:0;height:1px;margin:-1px;padding:0;width:1px;clip:rect(0 0 0 0);overflow:hidden;white-space:nowrap;word-wrap:normal'

    // Use shadow DOM here to avoid any potential CSS bleed
    const shadow = container.attachShadow({ mode: 'open' })
    shadow.appendChild(announcer)
    document.body.appendChild(container)
    return announcer
  }
}

const MetadataReadyContext = createContext<(() => void) | null>(null)

// Rendered alongside the resolved metadata, so its effect runs after React has
// committed the destination's title, including when metadata streams in later.
export function MetadataReady() {
  const onReady = useContext(MetadataReadyContext)
  useEffect(() => {
    onReady?.()
  }, [onReady])
  return null
}

export function AppRouterAnnouncer({
  children,
  tree,
}: {
  children: ReactNode
  tree: FlightRouterState
}) {
  const initialTree = useRef(tree)
  const hasNavigated = useRef(false)
  useLayoutEffect(() => {
    // A navigation can finish before the initial page's metadata resolves.
    // Track it independently of the first metadata-ready notification. The
    // layout effect runs before MetadataReady's passive effect in this commit.
    if (tree !== initialTree.current) hasNavigated.current = true
  }, [tree])
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const announcer = getAnnouncerNode()
    setPortalNode(announcer)
    return () => {
      const container = document.getElementsByTagName(ANNOUNCER_TYPE)[0]
      if (container?.isConnected) {
        document.body.removeChild(container)
      }
    }
  }, [])

  const [routeAnnouncement, setRouteAnnouncement] = useState('')
  const previousTitle = useRef<string | undefined>(undefined)

  const onMetadataReady = useCallback(() => {
    let currentTitle = ''
    if (document.title) {
      currentTitle = document.title
    } else {
      const pageHeader = document.querySelector('h1')
      if (pageHeader) {
        currentTitle = pageHeader.innerText || pageHeader.textContent || ''
      }
    }

    // Only announce the title change, but not for the first load because screen
    // readers do that automatically.
    if (hasNavigated.current && previousTitle.current !== currentTitle) {
      setRouteAnnouncement(currentTitle)
    }
    previousTitle.current = currentTitle
  }, [])

  return (
    <MetadataReadyContext.Provider value={onMetadataReady}>
      {children}
      {portalNode ? createPortal(routeAnnouncement, portalNode) : null}
    </MetadataReadyContext.Provider>
  )
}
