import { useState } from 'react'
import { items, maxItems, advances, resources, stats, troops, buildings } from '../catalog'
export function Guide() {
  const [tab, set] = useState(0)
  return (
    <>
      <h2>How to play</h2>
      <div className="tabs">
        {['Orders', 'Economy', 'Army', 'Ages'].map((s, i) => (
          <button key={s} aria-pressed={tab === i} onClick={() => set(i)}>
            {s}
          </button>
        ))}
      </div>
      <div className="notes">
        {!tab && (
          <>
            <p>
              <b>Destroy every enemy Town Hall.</b> Scout to locate enemy towns. Select a Pathfinder and press E to
              explore. Your map remembers buildings as you last saw them. Keep one finished hall to survive. You
              can also win by defending a completed Sunspire for two minutes.
            </p>
            <p>
              <b>Match length.</b> The planned length is 20 minutes for 2 commanders, 30 for 3–4, 45 for 5–8 and 60
              for 9–16. Town Halls resist early attacks and weaken after the planned length. The Sunspire becomes
              available after 80% of it.
            </p>
            <p>
              <b>Team games.</b> Choose the same team as your allies in Multiplayer. You share scouting, gates and
              shrine income. Use L and click the field or minimap to signal allies. Select a teammate in the
              standings to send 100 supplies. Click a battle report to jump to the action.
            </p>
            <p>
              <b>Capture river shrines.</b> Send soldiers to a gold diamond on the minimap. Stay inside the ring
              for six seconds to earn two gold per second. You keep the shrine after marching away. Enemies in the
              circle can interrupt income or take it back.
            </p>
            <p>
              <b>Select</b> with a click or drag around troops. Double-click a unit to select its kind nearby. Hold
              Shift to add or remove a unit. Hold Ctrl or Cmd while dragging to select only soldiers. Double-click
              a production building to select others of its kind.
            </p>
            <p>
              <b>Shift-click a unit button</b> to queue up to five at once. Each building holds 20 orders. Supplies
              are paid up front. Click a stack to cancel and refund one order. If housing is full, a trained unit
              waits at the front until you finish a cottage or a space opens.
            </p>
            <p>
              <b>Right-click</b> to move, gather, build, repair or attack. On touch, select a unit and tap a
              destination or target. Choose Move (M) to preview your formation, then click. Hold Shift for more
              destinations. Alt + right-click moves through a busy area without targeting anyone. S stops the
              group.
            </p>
            <p>
              <b>Rally (R).</b> Select a building that trains units. Choose Rally, then tap the field or minimap.
              You can also right-click a destination directly. Pick a resource with a Town Hall or Guild Hall to
              send new villagers straight to work. Each building keeps its flag until you move it or choose Clear.
            </p>
            <p>
              <b>Build in sequence.</b> Buildings snap together edge to edge on the grid. Look for a green
              footprint. Keep a villager selected and place buildings in order. Choose <b>Place multiple</b> to
              repeat a building, then Done. Hold Shift to queue other orders.
            </p>
            <p>
              <b>Idle villagers (I).</b> Click to cycle through available workers. Shift-click or press Shift + I
              to select them all. Click a training report to find the new unit.
            </p>
            <p>
              <b>Ring the town bell (B)</b> to send villagers to their nearest completed Town Hall. An empty hall
              fires one arrow. With villagers inside, it fires one per villager. They heal inside. Ring again to
              resume work.
            </p>
            <p>
              <b>Move the camera</b> with the mouse at a screen edge, arrow keys, a middle-button drag or the
              minimap. The edges also work while you drag a selection box. Scroll to zoom. Click the map to keep
              the mouse in the game, and press Esc to free it. The mouse button in the top bar turns this off. On
              touch, drag the field to pan.
            </p>
            <p>
              <b>Scouting and siege</b> · Press E with a Pathfinder, Knight or Tide Rider to explore. Enemy
              buildings stay on the map as you last saw them. Scout again to see what changed. Press T with a
              trebuchet to deploy or pack it. Attack a distant visible building and the crew will move into range
              and set up.
            </p>
            <p>
              <b>Formations</b> · Select several soldiers, cycle through Block, Line or Spread, then give a move
              order. Patrol sends them back and forth from their starting position to a destination, fighting along
              the way.
            </p>
            <p>
              <b>Stances</b> · Aggressive troops chase enemies. Defensive troops fight nearby, then return. Hold
              keeps them in place. Passive troops attack only on your order. A stance stays until you change it.
            </p>
            <p>
              <b>Heroes</b> · Call one hero at the Town Hall from the Guild Age. Kills near your hero give
              experience. Each level adds health and damage, and makes the skills stronger. Your hero starts with
              one skill (V), learns a second at level 3 (C) and the strongest at level 5 (X). Press J to find your
              hero. Click the hero picture on the left to find your hero, or to call a fallen hero back with the
              same level.
            </p>
            <p>
              <b>Creature camps</b> · The minimap shows every camp: green is easy, orange is medium, red is hard
              and a large mark is a boss. Camps are stronger far from the towns. Creatures attack troops who come
              close, but they do not go far. Each kill pays gold, and a boss pays each ally 250 gold. Kills near
              your hero give experience. New creatures come five minutes after a camp falls, but never close to
              your pieces.
            </p>
            <p>
              <b>Items</b> · The strongest creature of a camp drops an item, and harder camps drop better ones.
              Walk your hero over it to take it. Your hero carries {maxItems} items, shown next to the hero
              picture, and keeps them after a fall. Click an item with a blue edge, or press Alt and its number, to
              use it once. Right-click drops an item for an ally. A market sells simple items while your hero
              stands near it. The items are {items.map((i) => i.name + ' (' + i.text + ')').join(', ')}.
            </p>
            <p>
              <b>Garrison</b> · Right-click your hall, citadel or tower with soldiers to send them inside. They
              heal and add attack. Use Alt + right-click for villagers, or to load infantry into a ram. Select the
              building and choose Unload to bring them out.
            </p>
            <p>
              <b>Hotkeys</b> · A to attack-move or to attack the enemy you click, S to stop, H to hold ground until
              the next order, M to move, P to patrol, Backspace to cycle Town Halls, F1 for your hero, I for an
              idle villager, F for your army, Shift + F for soldiers in view, Space to jump to the latest attack, Q
              to train the first unit in a selected building, Esc to cancel or open the menu. Ctrl or Cmd + 1–9
              saves a group. Press its number or click its portrait to recall it. Press it twice to center the
              view. Shift + number adds the group to your selection. Ctrl + Shift + number adds your selection to
              the group.
            </p>
          </>
        )}
        {tab === 1 && (
          <>
            <p>
              <b>Opening economy.</b> In Frontier and Town, try two villagers on food, one on wood and one on gold.
              The Guild Age costs 220 food and 60 gold. Select your Town Hall to see what you still need. Training
              more villagers first can pay off on longer maps.
            </p>
            <p>
              In new skirmishes and online games, four deposits near your Town Hall each contain 1,500 gold. Build
              windmills and storehouses nearby for shorter trips. A market exchanges lots of 100 goods for gold.
              Each trade shifts prices for both sides. Choose a building and click a clear patch to start work.
              Additional villagers can help.
            </p>
            <p>
              <b>Expand your town.</b> From the Guild Age, select a villager, then choose Civic and Town Hall. An
              extra hall costs 300 wood and 150 stone. Each completed hall adds 8 population spaces up to the
              200-unit limit, trains villagers and takes all resources.
            </p>
            <p>
              <b>Construction</b> · Drag out up to 20 walls at once. Select a finished section and choose Add gate
              to open a passage for your army. Click a construction site to see the crew, add an idle builder or
              reclaim unused supplies. Right-click a damaged structure with villagers to repair it for one stone
              per 24 HP on masonry, one wood otherwise.
            </p>
            <p>
              <b>Hauling</b> · Villagers share the work of felling trees and hunting. Select a resource to send an
              idle villager or locate its drop-off. Groups split into pairs across nearby patches. Select a worker
              to see the route. Press R to deliver a partial load and return to work. A mill or storehouse sends
              its builders to a nearby resource. Builders return to their previous gathering job after ordinary
              construction. Hover supplies to see income and cargo still in transit.
            </p>
            <p>
              <b>Trade routes</b> · Finish two markets, then train a caravan. It runs automatically from its
              birthplace to the farthest friendly market. A longer trip earns more gold. Use Trade to start a new
              route from the nearest market.
            </p>
            <p>
              <b>Farming</b> · Send one villager to each farm to increase production. Builders tend their new farm
              unless another order is queued. Farmers reap a row at a time and carry grain to a nearby mill or
              hall. Short trips keep the stockpile growing. Unstaffed farms provide a small automatic yield. A
              field yields 420 food. Auto replanting spends 35 wood when it runs out and takes six seconds. Click
              Auto on to switch to manual planting.
            </p>
            {buildings.map((k) => (
              <p key={k}>
                <b>{stats[k].name}</b> · {stats[k].description}
              </p>
            ))}
          </>
        )}
        {tab === 2 && (
          <>
            <p>
              <b>Guard a unit.</b> Select infantry, archers or riders and right-click a friendly unit. They follow,
              engage nearby threats and return. Use Stop to end the escort.
            </p>
            <p>
              <b>Time your attack.</b> A move order interrupts a windup. Pull back before melee contact or dodge
              arrows after release. Knights and Pathfinders charge after a straight run for 50% extra damage
              against troops. Braced pikes cancel this bonus.
            </p>
            <p>
              <b>Bombard</b> · Press G with a catapult or trebuchet and click the ground. Shots keep falling until
              you issue another order. The inner ring shows a trebuchet’s blind spot. Spread out and keep moving to
              dodge incoming stones.
            </p>
            <p>
              <b>Focus fire</b> · Right-click an enemy in range with a tower, citadel or hall selected. Ballistics
              at the Academy lets defenders and missile troops lead moving targets. A sudden change of direction
              can still evade the shot.
            </p>
            <p>
              <b>Hold</b> · Station pikemen ahead of archers. Braced pikes hit mounted enemies 50% harder. Hover an
              enemy with a soldier selected to preview damage.
            </p>
          </>
        )}
        {tab === 2 &&
          troops.map((k) => (
            <p key={k}>
              <b>{stats[k].name}</b> · {stats[k].hp} HP · {stats[k].power} attack
              <br />
              {stats[k].description}
            </p>
          ))}
        {tab === 3 && (
          <>
            <p>
              Frontier and Town begin in the <b>Founding Age</b>. Stronghold starts in the Crown Age. Imperial
              starts in the final age with several upgrades already researched. Select your Town Hall to advance.
            </p>
            {advances.map((a) => (
              <p key={a.name}>
                <b>{a.name}</b> · {a.seconds}s<br />
                {resources
                  .filter((k) => a.cost[k])
                  .map((k) => a.cost[k] + ' ' + k)
                  .join(' · ')}
                <br />
                {a.description}
              </p>
            ))}
            <p>
              Research Iron Tools at your Town Hall. Improve weapons and armor at the Blacksmith. Open the Tech
              Tree for all upgrades.
            </p>
          </>
        )}
      </div>
    </>
  )
}
