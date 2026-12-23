import { make } from './windows.js';

const readableZoom = 27;

function setTag(tag, text, mood = '') {
  if (tag.text === text && tag.node.dataset.mood === mood) return;
  tag.text = text;
  tag.node.dataset.mood = mood;
  tag.node.textContent = text;
  tag.size = [tag.node.offsetWidth, tag.node.offsetHeight];
}

/** Lower layers sit behind higher ones. Within a layer, nearer people win. */
const layers = { sign: 0, badge: 5000, speech: 10_000, hovered: 20_000 };

function putTag(tag, [x, y], { layer, isAbove, pageWidth = 0 }) {
  let left = Math.round(x - tag.size[0] / 2);
  // The sign of a boardroom at the edge of the page moves over to be readable.
  if (pageWidth > 0 && x > 0 && x < pageWidth)
    left = Math.max(4, Math.min(left, pageWidth - tag.size[0] - 4));
  const top = Math.round(isAbove ? y - tag.size[1] : y);
  tag.node.style.transform = `translate(${left}px, ${top}px)`;
  tag.node.style.zIndex = layers[layer] + Math.max(0, Math.round(y));
}

/** The corner of a department furthest from the camera, where a sign hides nobody. */
function farCorner(scene, { x, z, width, depth }) {
  const { yaw } = scene.camera;
  return [
    Math.sin(yaw) > 0 ? x + 0.3 : x + width - 0.3,
    1.35,
    Math.cos(yaw) > 0 ? z : z + depth,
  ];
}

/** In front of a boardroom, where the floor is empty. */
function nearEdge(scene, { x, z, width, depth }) {
  return [x + width * 0.3, 0, Math.cos(scene.camera.yaw) > 0 ? z + depth : z];
}

/** The signs, badges and speech bubbles that float over a scene. */
export class Tags {
  constructor(container) {
    this.container = container;
    this.tags = new Map();
  }

  tagFor(key, className) {
    let tag = this.tags.get(key);
    if (!tag) {
      tag = { node: make('div', className), size: [0, 0], text: null };
      this.tags.set(key, tag);
      this.container.append(tag.node);
    }
    tag.isUsed = true;
    return tag;
  }

  /** hoverText gives the full badge of the person under the pointer. */
  draw(scene, hoveredId, hoverText) {
    for (const tag of this.tags.values()) tag.isUsed = false;
    const isReadable = scene.camera.zoom > readableZoom;
    const { zones, boardrooms, frontDesk } = scene.plan;
    const inFront = frontDesk.isBusy ? [...boardrooms, frontDesk] : boardrooms;
    // A sign would hide the hat of someone who is being customized.
    const isPosing = [...scene.people.values()].some(
      ({ pose }) => pose === 'posing'
    );
    for (const zone of isPosing ? [] : [...zones, ...inFront]) {
      const isBoardroom = inFront.includes(zone);
      const sign = this.tagFor(`sign ${zone.name}`, 'sign');
      sign.node.style.setProperty('--color', zone.color);
      setTag(sign, zone.name);
      const place = isBoardroom ? nearEdge : farCorner;
      putTag(sign, scene.project(place(scene, zone)), {
        layer: 'sign',
        isAbove: !isBoardroom,
        pageWidth: isBoardroom ? scene.canvas.clientWidth : 0,
      });
    }
    for (const [id, person] of scene.people) {
      const { employee } = person;
      const pose = person.pose === 'ringing' ? 'needs-you' : person.pose;
      const { isBehind } = person.seat;
      const isHovered = hoveredId === id;
      if (employee.faded && !isHovered) continue;
      if ((isReadable && !isBehind) || isHovered) {
        const badge = this.tagFor(`badge ${id}`, 'badge');
        setTag(badge, isHovered ? hoverText(id) : employee.badge);
        badge.node.style.maxWidth = isHovered ? '420px' : '';
        putTag(badge, scene.project(person.seat.badge), {
          layer: isHovered ? 'hovered' : 'badge',
          isAbove: false,
        });
      }
      if (employee.isUnread) {
        // From far away this is only a blue dot, like the one in Claude.
        const mark = this.tagFor(`speech ${id}`, 'speech');
        setTag(mark, isReadable || isHovered ? 'Unread' : '', 'unread');
        putTag(mark, scene.project([person.x, 2.1, person.z]), {
          layer: 'speech',
          isAbove: true,
        });
        continue;
      }
      if (employee.isSeated) {
        if (!isReadable && !isHovered) continue;
        const later = this.tagFor(`speech ${id}`, 'speech');
        setTag(later, 'Later', 'later');
        putTag(later, scene.project([person.x, 2.1, person.z]), {
          layer: 'speech',
          isAbove: true,
        });
        continue;
      }
      const speech = {
        working: employee.line,
        'needs-you': employee.line,
        asleep: 'z Z z',
      }[pose];
      if (!speech || (!isReadable && pose === 'working' && !isHovered))
        continue;
      // The sign already counts those further back in line.
      if (pose === 'needs-you' && isBehind && !isHovered) continue;
      const bubble = this.tagFor(`speech ${id}`, 'speech');
      // From far away a question is only a mark, or questions would hide the room.
      const isMark = pose === 'needs-you' && !isReadable && !isHovered;
      setTag(bubble, isMark ? '?' : speech, isMark ? 'asks' : pose);
      const height = { asleep: 1.7, working: 2, 'needs-you': 2.8 }[pose];
      putTag(bubble, scene.project([person.x, height, person.z]), {
        layer: 'speech',
        isAbove: true,
      });
    }
    const { dog } = scene;
    if (isReadable || hoveredId === 'pico') {
      const name = this.tagFor('badge pico', 'badge');
      setTag(name, 'Pico');
      putTag(name, scene.project([dog.x + 0.4, dog.y, dog.z + 0.4]), {
        layer: hoveredId === 'pico' ? 'hovered' : 'badge',
        isAbove: false,
      });
    }
    if (dog.isBarking(scene.lastTime / 1000)) {
      const woof = this.tagFor('speech pico', 'speech');
      setTag(woof, 'Woof!');
      putTag(woof, scene.project([dog.x, dog.y + 1.3, dog.z]), {
        layer: 'hovered',
        isAbove: true,
      });
    }
    for (const [key, tag] of this.tags) {
      if (tag.isUsed) continue;
      tag.node.remove();
      this.tags.delete(key);
    }
  }
}
