import { z } from 'zod'
import {
  queueLimit,
  populationCap,
  resources,
  buildings,
  formations,
  stances,
  troops,
  goods,
  tech,
  items,
  maxItems,
  maxPlayers,
  type Research,
  type Command,
} from './catalog'
import { maxWidth, maxHeight } from './world'
const id = z.number().int().positive()
const ids = z.array(id).min(1).max(populationCap)
const to = z.object({ x: z.number().min(0).max(maxWidth), y: z.number().min(0).max(maxHeight) })
const order = z.union([
  z.object({ type: z.enum(['move', 'march', 'patrol', 'bombard']), to }),
  z.object({ type: z.literal('target'), id: z.number().int() }),
])
export const battleCommand: z.ZodType<Command> = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['abandon', 'autoSeed', 'reseed', 'gatehouse']), id }),
  z.object({ type: z.literal('deliver'), ids }),
  z.object({ type: z.literal('signal'), to }),
  z.object({
    type: z.literal('aid'),
    recipient: z
      .number()
      .int()
      .min(0)
      .max(maxPlayers - 1),
    key: z.enum(resources),
  }),
  z.object({ type: z.literal('bell') }),
  z.object({ type: z.literal('special'), ids, action: z.enum(['explore', 'deploy', 'tradeRoute']) }),
  z.object({ type: z.literal('trade'), key: z.enum(goods), buy: z.boolean() }),
  z.object({ type: z.literal('resign') }),
  z.object({
    type: z.literal('build'),
    kind: z.enum(buildings),
    ids,
    to,
    end: to.optional(),
    append: z.boolean().optional(),
  }),
  z.object({ type: z.literal('stance'), ids, stance: z.enum(stances) }),
  z.object({ type: z.literal('garrison'), ids, id, append: z.boolean().optional() }),
  z.object({ type: z.literal('unload'), id }),
  z.object({ type: z.literal('power'), id, skill: z.number().int().min(0).max(2).optional() }),
  z.object({
    type: z.literal('item'),
    id,
    slot: z
      .number()
      .int()
      .min(0)
      .max(maxItems - 1),
    action: z.enum(['use', 'drop']),
  }),
  z.object({
    type: z.literal('buy'),
    id,
    item: z
      .number()
      .int()
      .min(0)
      .max(items.length - 1),
  }),
  z.object({
    type: z.literal('order'),
    ids,
    append: z.boolean().optional(),
    order: order.optional(),
    formation: z.enum(formations).optional(),
  }),
  z.object({
    type: z.literal('train'),
    id,
    kind: z.enum([...troops, 'advance', ...(Object.keys(tech) as Research[])]),
  }),
  z.object({
    type: z.literal('cancel'),
    id,
    index: z
      .number()
      .int()
      .min(0)
      .max(queueLimit - 1),
  }),
])
