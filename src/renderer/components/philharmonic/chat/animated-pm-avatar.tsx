import {
  BOT_AVATAR_OVERSCAN,
  BOT_AVATAR_RISE,
  BotAvatarSim,
  drawBotAvatarFrame
} from 'bot-avatars'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import { useInView } from '@/hooks/use-in-view'
import { cn } from '@/lib/utils'

import type { HueName } from '../lib/hue'
import { ODY_COLORS, ODY_MATERIAL, ODY_SHAPES } from '../lib/ody-material'

export type PmAvatarMotion = 'idle' | 'working'

/** One live Ody in a fixed-size slot. The still artwork stays visible until
 * the canvas has painted, including while the renderer is loading. */
export default function AnimatedPmAvatar({
  hue,
  size,
  motion,
  still
}: {
  hue: HueName
  size: number
  motion: PmAvatarMotion
  still: ReactNode
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const simulationRef = useRef<BotAvatarSim | null>(null)
  const [ready, setReady] = useState(false)
  const inView = useInView(canvasRef)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !inView || typeof Path2D === 'undefined') return
    const context = canvas.getContext('2d')
    if (!context) return

    const simulation = (simulationRef.current ??= new BotAvatarSim(
      Math.random()
    ))
    simulation.setTurn(0.65)
    simulation.setJump({ every: 0 })
    simulation.setState(motion === 'working' ? 'working' : 'default')

    const path = new Path2D(ODY_SHAPES[hue])
    const pixels = Math.round(size * Math.min(window.devicePixelRatio || 1, 2))
    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = canvas.height = pixels
    }
    const scale = pixels / size
    // Crop the renderer's animation overscan to Ody's usual square slot.
    const box = size * 0.98
    const offset = (size - box * BOT_AVATAR_OVERSCAN) / 2
    let frameId = 0
    let previous = 0
    let firstPaint = true

    const stop = () => {
      cancelAnimationFrame(frameId)
      frameId = 0
      previous = 0
    }
    const frame = (now: number) => {
      // Thirty frames per second is plenty for a 26–34px avatar.
      if (!previous || now - previous >= 1000 / 30 - 1) {
        simulation.update(previous ? (now - previous) / 1000 : 0)
        previous = now
        const pose = simulation.pose
        context.setTransform(
          scale,
          0,
          0,
          scale,
          offset * scale,
          (offset - box * BOT_AVATAR_RISE) * scale
        )
        try {
          drawBotAvatarFrame(
            context,
            box,
            {
              ...pose,
              // The stock working state hops and flips; keep the movement
              // within a small avatar without affecting the row's layout.
              yaw: Math.sin(pose.yaw) * 0.38,
              pitch: pose.pitch * 0.5,
              roll: pose.roll * 0.5,
              y: pose.y * 0.1,
              sx: 1 + (pose.sx - 1) * 0.35,
              sy: 1 + (pose.sy - 1) * 0.35,
              whirl: 0
            },
            {
              ...ODY_MATERIAL,
              path,
              typeKey: `actovia-ody-${hue}`,
              color: ODY_COLORS[hue],
              still: firstPaint
            }
          )
        } catch {
          // A missing Canvas capability should leave the same still avatar.
          setReady(false)
          stop()
          return
        }
        if (firstPaint) {
          firstPaint = false
          setReady(true)
        }
      }
      frameId = requestAnimationFrame(frame)
    }
    const syncVisibility = () => {
      if (document.hidden) stop()
      else if (!frameId) frameId = requestAnimationFrame(frame)
    }
    document.addEventListener('visibilitychange', syncVisibility)
    syncVisibility()
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility)
      stop()
    }
  }, [hue, inView, motion, size])

  return (
    <span
      className="relative inline-flex shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className={cn('absolute inset-0', ready && 'invisible')}>
        {still}
      </span>
      <canvas
        ref={canvasRef}
        data-slot="ody-animated-avatar"
        data-motion={motion}
        className={cn('absolute inset-0 size-full', !ready && 'invisible')}
        onPointerMove={(event) => {
          if (
            event.pointerType !== 'mouse' ||
            !window.matchMedia('(hover: hover) and (pointer: fine)').matches
          )
            return
          const bounds = event.currentTarget.getBoundingClientRect()
          simulationRef.current?.setPointer(
            ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
            ((event.clientY - bounds.top) / bounds.height) * 2 - 1,
            0.5
          )
        }}
        onPointerLeave={() => simulationRef.current?.setPointer(0, 0, 0)}
      />
    </span>
  )
}
