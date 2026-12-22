/**
 * Shopmade's woodworking knowledge base: what the design and review agents read on every job.
 * Written in our own words from the standard references (USDA Wood Handbook, American Softwood Lumber Standard PS 20,
 * APA PS 1, NHLA grading rules, and the established furniture-construction literature).
 * Sent as a cached system block, so it costs little after the first call.
 */
import { ANATOMY } from './anatomy'
import { LEGS } from './legs'
import { TOPS } from './tops'
import { JOINERY } from './joinery'
import { MATERIALS } from './materials'
import { MOVEMENT } from './movement'
import { SIZES } from './sizes'
import { LISTINGS } from './listings'

export const CHAPTERS = { ANATOMY, LEGS, TOPS, JOINERY, MATERIALS, MOVEMENT, SIZES, LISTINGS }

/** For agents that design and review: everything that decides what the piece looks like and how it's built */
export const DESIGN_KNOWLEDGE = [ANATOMY, LEGS, TOPS, JOINERY, LISTINGS, SIZES, MATERIALS, MOVEMENT].join('\n\n')
/** For the reviewer comparing drawings to photos: what things look like and are called */
export const REVIEW_KNOWLEDGE = [ANATOMY, LEGS, TOPS, LISTINGS].join('\n\n')
