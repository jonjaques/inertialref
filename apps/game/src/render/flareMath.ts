/*
 * The lens flare's geometry, kept free of Three.js so it runs under Node.
 *
 * A flare is a property of the *camera*, not the sky, and the two questions it
 * asks every frame are pure arithmetic: is the star actually visible from
 * here, and is it about to slip behind a limb. Answering them by reading the
 * depth buffer back is the classic approach and is a pipeline stall on WebGPU;
 * answering them against the scene description is exact, free, and testable —
 * the renderer already knows where every body is and how big it is.
 */

import { diskShare } from '@inertialref/rendering'

export interface FlareVector {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface FlareOccluder {
  /** Body center, render space. */
  readonly position: FlareVector
  /** Drawn radius, render space. */
  readonly radius: number
}

/**
 * The body actually in front of the star, when one is.
 *
 * A star does not stop existing when a planet crosses it: its corona and the
 * light bent around the limb outline the occluder, which is the whole picture
 * of an eclipse and the one thing the visibility ramp alone cannot say. The
 * flare needs the occluder's *own* position and size to draw that ring, so the
 * visibility test — which already has both in hand — hands them back.
 */
export interface FlareEclipse {
  /** The occluder's center, render space. */
  readonly position: FlareVector
  /** Its drawn radius, render space. */
  readonly radius: number
  /** Its distance from the camera, render space. */
  readonly distance: number
  /** How deep the eclipse is: 0 at first contact, 1 at full occultation. */
  readonly depth: number
}

export interface FlareVisibility {
  /**
   * How much of the flare survives, 0..1. Zero behind a body, one in the
   * clear, and a smooth ramp across the limb — the ramp is the sunset: a
   * finite solar disk does not blink out, it slides under the horizon.
   */
  readonly visibility: number
  /**
   * How close the sight line grazes the nearest limb, 1 at the limb rising to
   * 0 away from it. This drives the flare's reddening: a star seen just over
   * a limb is seen through the deepest possible slant of that body's air,
   * whatever color that body reddens light to.
   */
  readonly graze: number
  /** The body in front of the star, deepest first; null in the clear. */
  readonly eclipse: FlareEclipse | null
}

/** What a star behind its occluders gives the lens, and where from. */
export interface StarGlare extends FlareVisibility {
  /**
   * The point the glare stands on, render space: the star's center, or where a
   * moon covers that, the middle of what it leaves (`glareOver`).
   */
  readonly glare: FlareVector
}

/** Below this the flare is fully eclipsed; above the outer edge, untouched. */
const ECLIPSE_INNER = 0.985
const ECLIPSE_OUTER = 1.03
/** The graze band: how far past the limb the reddening reaches. */
const GRAZE_OUTER = 1.3
/**
 * An eye under this many of a body's radii over its surface stands on it,
 * and its horizon is the test (`sunVisibility`); the test blends in from a
 * quarter of that, so a ship climbing out never steps. Two hundredths: 127 km
 * over Earth and 68 km over Mars, every ground view and no limb composition,
 * which stand at 1.04 radii and keep the ramp.
 */
const STANDING = 0.02
/**
 * A body this many of the star's own radii across, or fewer, hides the star by
 * the share of the disk it covers, the arithmetic every surface is shaded by;
 * from twice that the ramp is the whole of it. The ramp is 4.5% of the body's
 * radius wide and the star's disk is two of its own, so at 44 the two are one
 * width: under it the ramp has a moon put the flare out in a fifth of the
 * time it takes to cross the star, with half the star still showing.
 */
const DISK_SHARE = 30
/**
 * A body from a fifth of the star's width to seven tenths of it takes the
 * star from a disk with a spot on it to a ring. Phobos over the Sun is 0.6.
 */
const SPOT = 0.2
const RING = 0.7
/** The Sun's angular radius from Earth, radians: the disk a setting sun fades over where none is given. */
export const SUN_ANGULAR_RADIUS = 0.0047

const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * How far an eye `above` a body's radii over its surface stands on it, 0..1:
 * whole under a quarter of `STANDING`, and nothing past it. The horizon test
 * and the ground the flare is hidden by (`SunFlare`) both blend in on this,
 * so neither steps as a ship climbs out.
 */
export function standingWeight(above: number): number {
  return 1 - smooth(STANDING / 4, STANDING, above)
}

/**
 * The glare of a star with a body of about its own size in front: how much,
 * and how far from the star's center it stands, away from the body's. All
 * three are angular, `apart` between the two centers.
 *
 * The flare is one point's, and a lens long enough to resolve the disk shows
 * a glare left at the center as a lamp on the body's dark face. So it rides
 * the body's edge into the crescent and ends in the middle of it, which is
 * the diamond of a diamond ring. A ring of the star has no such place: its
 * glare goes as the thin side of it nears the width of the thick one, and is
 * out when the two are even.
 */
function glareOver(
  star: number,
  across: number,
  apart: number,
): { readonly share: number; readonly shift: number } {
  const share = diskShare(star, across, apart)
  // How far past the star's center the body reaches, toward the thick side.
  const past = Math.min(star, across - apart)
  if (past <= 0 || past >= star) return { share, shift: 0 }
  const thick = star - past
  const thin = Math.max(0, star - across - apart)
  const hollow = smooth(SPOT, RING, across / star)
  return {
    share: share * (1 - (hollow * thin) / thick),
    shift: hollow * (past + (thick / 2) * smooth(0, 1, past / star)),
  }
}

/**
 * Visibility of `sun` from `camera` past a set of spherical occluders.
 *
 * Each body's contribution comes from the closest approach of the sight
 * *segment* to its center — the segment, not the line, because a body behind
 * the camera or beyond the star occludes nothing however well aligned it is.
 *
 * Standing on a body, that closest approach is quadratic in the sun's
 * elevation, so a ramp in it keeps a sun three degrees under the horizon at
 * half visibility and draws its glare through the ground. Under `STANDING`
 * radii over a body's surface the test is the sun's elevation against the
 * horizon's dip, fading across the disk's own diameter (`sunRadius`), as a
 * setting sun does. The horizon only takes the flare away: where the sun
 * is up the ramp's own value stands.
 */
export function sunVisibility(
  camera: FlareVector,
  sun: FlareVector,
  occluders: readonly FlareOccluder[],
  sunRadius = SUN_ANGULAR_RADIUS,
): StarGlare {
  const dx = sun.x - camera.x
  const dy = sun.y - camera.y
  const dz = sun.z - camera.z
  const span = Math.hypot(dx, dy, dz)
  if (span === 0) {
    return { visibility: 1, graze: 0, eclipse: null, glare: sun }
  }

  let visibility = 1
  let graze = 0
  let eclipse: FlareEclipse | null = null
  let glare = sun
  let shifted = 0
  for (const body of occluders) {
    if (body.radius <= 0) continue
    const ox = body.position.x - camera.x
    const oy = body.position.y - camera.y
    const oz = body.position.z - camera.z
    const along = (ox * dx + oy * dy + oz * dz) / span
    // Behind the camera, or beyond the star: out of the sight line entirely.
    const t = Math.min(Math.max(along, 0), span)
    const cx = ox - (dx / span) * t
    const cy = oy - (dy / span) * t
    const cz = oz - (dz / span) * t
    const closest = Math.hypot(cx, cy, cz)
    const ratio = closest / body.radius

    const distance = Math.hypot(ox, oy, oz)
    const above = distance / body.radius - 1
    let eclipsed = smooth(ECLIPSE_INNER, ECLIPSE_OUTER, ratio)
    if (above > 0 && above < STANDING) {
      // The eye's up is away from the center; the sun's elevation is over
      // the horizontal there, and the horizon dips below it by the eye's
      // height.
      const elevation = Math.asin(
        Math.min(
          1,
          Math.max(-1, -(ox * dx + oy * dy + oz * dz) / (distance * span)),
        ),
      )
      const dip = -Math.acos(Math.min(1, body.radius / distance))
      const standing = smooth(dip - sunRadius, dip + sunRadius, elevation)
      const weight = standingWeight(above)
      // The horizon's own visibility multiplies the ramp's, so where the
      // sun is up nothing moves and the fade spans the sun's disk.
      eclipsed *= 1 - weight + weight * standing
    }
    // Beyond the star is behind it, and behind the camera nothing is in front.
    if (sunRadius > 0 && distance > 0 && along > 0 && along < span) {
      const across = Math.asin(Math.min(1, body.radius / distance))
      const byShare = 1 - smooth(DISK_SHARE, 2 * DISK_SHARE, across / sunRadius)
      if (byShare > 0) {
        const apart = Math.atan2(closest, along)
        const { share, shift } = glareOver(sunRadius, across, apart)
        eclipsed += (share - eclipsed) * byShare
        // Two bodies over one star: the glare stands clear of the deeper.
        if (closest > 0 && shift * byShare > shifted) {
          shifted = shift * byShare
          const away = Math.tan(shifted) * span
          glare = {
            x: sun.x - (cx / closest) * away,
            y: sun.y - (cy / closest) * away,
            z: sun.z - (cz / closest) * away,
          }
        }
      }
    }
    visibility *= eclipsed
    // Only a body actually in front of the camera can put its limb in the
    // shot. The graze band is one-sided: inside the eclipse it is the
    // eclipse's problem.
    if (along > 0) {
      graze = Math.max(graze, 1 - smooth(1, GRAZE_OUTER, ratio))
      const depth = 1 - smooth(ECLIPSE_INNER, ECLIPSE_OUTER, ratio)
      if (depth > 0 && (eclipse === null || depth > eclipse.depth)) {
        eclipse = {
          position: body.position,
          radius: body.radius,
          distance: Math.hypot(ox, oy, oz),
          depth,
        }
      }
    }
  }
  return { visibility, graze, eclipse, glare }
}

/**
 * Where each flare element sits on screen: on the line from the star's image
 * through the frame's center, at parameter `t` — 0 on the star, 1 at the
 * center, beyond 1 mirrored past it. That line is the axis of symmetry of a
 * real lens, which is why every photographed ghost lies on it.
 */
export const ghostPosition = (
  sunNdcX: number,
  sunNdcY: number,
  t: number,
): { readonly x: number; readonly y: number } => ({
  x: sunNdcX * (1 - t),
  y: sunNdcY * (1 - t),
})

/** Fade as the star's image leaves the frame; a lens flares what it sees. */
export function edgeFade(sunNdcX: number, sunNdcY: number): number {
  const edge = Math.max(Math.abs(sunNdcX), Math.abs(sunNdcY))
  return 1 - smooth(1.1, 1.5, edge)
}

/**
 * A disk on screen as a ghost meets it: its center and its radius in NDC
 * units of the frame's height, with x corrected for the aspect so a
 * distance in these units is a distance on screen.
 */
export interface FlareDisk {
  readonly x: number
  readonly y: number
  readonly radius: number
}

/**
 * A body whose angular radius is past this is the ground and not a disk:
 * its edge is the horizon, and a ghost over a ground view keeps its place
 * in the sky. Sixty degrees — a limb composition from 1.04 radii stands at
 * 74°, and a raking disk filling the frame subtends under twenty.
 */
export const GHOST_DISK_LIMIT = Math.PI / 3

/**
 * How much of a ghost survives where it lands on a body's disk, 0..1.
 *
 * A flare happens inside the lens, in front of everything, and the ISS
 * sunset photographs do show ghosts over the dark Earth. What no photograph
 * shows is a colored ring sitting on a crescent's limb as if it were the
 * planet's, which is what the chain draws whenever a composition puts a body
 * between the star's image and the frame's center — every crescent in the
 * planetarium, with the aperture ghost mirrored past center onto the limb.
 * So a ghost fades as it overlaps a disk: whole where it clears the disk by
 * its own radius, gone with its center inside it, and a smooth ramp between
 * so a drifting ghost never pops. `ghost.radius` is the ghost's own, in the
 * disk's units.
 *
 * Only a disk the ghost's own size or larger takes it whole. A ghost has no
 * limb to sit on over a moon a few pixels across, and weighed whole, every
 * dot in the frame puts out the ghost that wanders over it — a blink as the
 * chain sweeps past. The weight rises with the disk to the ghost's radius,
 * so a disk growing through it fades its ghost in rather than stepping.
 */
export function ghostCover(
  ghost: FlareDisk,
  disks: readonly FlareDisk[],
): number {
  const size = Math.max(ghost.radius, 1e-6)
  let cover = 1
  for (const disk of disks) {
    const distance = Math.hypot(ghost.x - disk.x, ghost.y - disk.y)
    const clear = smooth(0, 1, (distance - disk.radius) / size)
    cover *= 1 - smooth(0, size, disk.radius) * (1 - clear)
  }
  return cover
}
