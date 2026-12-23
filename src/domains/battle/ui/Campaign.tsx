import { useState } from 'react'
import { Play, Check, Swords } from 'lucide-react'
import { maps, houses, type Battle } from '../catalog'
import { campaign, chapters, missionSummary } from '../missions'
import { chapterKey } from './session'
import { Crest } from './Setup'
import { Portrait } from './Commands'

export function Campaign({ start }: { start: (b: Battle) => void }) {
  const [scores] = useState(() => chapters.map((_, i) => Number(localStorage.getItem(chapterKey(i) + '-best'))))
  const [idx, select] = useState(() =>
    Math.max(
      0,
      scores.findIndex((n) => !n),
    ),
  )
  const ch = chapters[idx]
  const previous = localStorage.getItem(chapterKey(idx))
  return (
    <>
      <span className="kicker">The river campaign</span>
      <h2>The Salt Road</h2>
      <div className="chapters">
        {chapters.map((chapter, i) => (
          <button key={chapter.title} aria-pressed={idx === i} onClick={() => select(i)}>
            <Portrait kind={chapter.art} />
            <small>
              {scores[i] ? (
                <>
                  <Check size={14} /> {Math.floor(scores[i] / 600)}m {Math.floor(scores[i] / 10) % 60}s
                </>
              ) : (
                'Chapter ' + (i + 1)
              )}
            </small>
            <b>{chapter.title}</b>
          </button>
        ))}
      </div>
      <div className="briefing">
        <span>
          <Crest house={ch.house} />
          {houses[ch.house].name} · {maps[ch.map]}
        </span>
        <p>{ch.story}</p>
        <b>{ch.goal}</b>
        <p className="hint">{ch.hint}</p>
      </div>
      <div className="launch">
        {previous && (
          <button className="cta resume" onClick={() => start(JSON.parse(previous))}>
            <Play />
            Continue
          </button>
        )}
        <button className="cta" onClick={() => start(campaign(idx))}>
          <Swords />
          {previous ? 'Restart' : 'Begin chapter'}
        </button>
      </div>
    </>
  )
}
export function MissionNote({ b, onHint }: { b: Battle; onHint: (s: string) => void }) {
  const ch = missionSummary(b)
  return (
    <button className="missionNote" title={ch.hint} onClick={() => onHint(ch.hint)}>
      <Portrait kind={ch.art} />
      <div>
        <span>
          {ch.title} · {ch.status}
        </span>
        <b>{ch.goal}</b>
        <progress value={ch.fraction} max={1} />
      </div>
    </button>
  )
}
