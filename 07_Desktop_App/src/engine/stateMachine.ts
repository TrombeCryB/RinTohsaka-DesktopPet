/**
 * Project RIN — Hierarchical Pet Behavior State Machine (Section 15)
 * Orthogonal state dimensions with strict priority arbitration:
 *   User Interaction > External Agent Event > Talking > Ambient Random Behavior.
 */

import type { ExpressionBlend, ExpressionName } from './expressionSystem';
import type { PropId } from './skinsCatalog';

export type CorePetState =
  | 'Idle'
  | 'Observing'
  | 'Thinking'
  | 'Working'
  | 'Talking'
  | 'Annoyed'
  | 'Dragging'
  | 'Walking'
  | 'Sitting'
  | 'Sleeping'
  | 'Waking'
  | 'ChangingSkin';

export type PriorityLevel = 0 | 1 | 2 | 3; // 0=ambient, 1=talking, 2=agent, 3=user

export interface PetStateSnapshot {
  coreState: CorePetState;
  expression: ExpressionBlend;
  motion: string;
  skinId: string;
  activeProps: PropId[];
  userActive: boolean;
  fullscreenPaused: boolean;
  agentStatus: 'idle' | 'working' | 'thinking' | 'completed' | 'failed' | 'waiting';
  lastInteractionAt: number;
  pokeStreak: number;
  priority: PriorityLevel;
}

export type PetEvent =
  | { type: 'USER_CLICK_HEAD' }
  | { type: 'USER_CLICK_BODY' }
  | { type: 'USER_DRAG_START' }
  | { type: 'USER_DRAG_END' }
  | { type: 'USER_SET_EXPRESSION'; blend: ExpressionBlend }
  | { type: 'USER_SET_MOTION'; motion: string }
  | { type: 'USER_TOGGLE_PROP'; prop: PropId; enabled?: boolean }
  | { type: 'SKIN_CHANGE_START'; skinId: string }
  | { type: 'SKIN_CHANGE_DONE'; skinId: string }
  | { type: 'SPEAK_START'; expression?: ExpressionName }
  | { type: 'SPEAK_END' }
  | { type: 'AGENT_EVENT'; status: PetStateSnapshot['agentStatus']; expression?: ExpressionName; motion?: string }
  | { type: 'SET_STATE'; state: CorePetState }
  | { type: 'IDLE_TICK'; now: number }
  | { type: 'FULLSCREEN_CHANGE'; active: boolean };

export interface StateActionEffect {
  voiceId?: string;
  subtitle?: string;
  expression?: ExpressionBlend;
  motion?: string;
}

export class PetStateMachine {
  private state: PetStateSnapshot;
  private pokeTimes: number[] = [];
  private lastAmbientAt = 0;
  private listeners = new Set<(snap: PetStateSnapshot) => void>();

  constructor(initialSkinId = 'widget') {
    const now = Date.now();
    this.state = {
      coreState: 'Idle',
      expression: { primary: 'Neutral' },
      motion: 'idle',
      skinId: initialSkinId,
      activeProps: [],
      userActive: true,
      fullscreenPaused: false,
      agentStatus: 'idle',
      lastInteractionAt: now,
      pokeStreak: 0,
      priority: 0,
    };
    this.lastAmbientAt = now;
  }

  getSnapshot(): PetStateSnapshot {
    return { ...this.state, activeProps: [...this.state.activeProps], expression: { ...this.state.expression } };
  }

  subscribe(fn: (snap: PetStateSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  dispatch(event: PetEvent): StateActionEffect {
    const now = Date.now();
    const effect: StateActionEffect = {};

    switch (event.type) {
      case 'USER_CLICK_HEAD': {
        this.state.lastInteractionAt = now;
        this.state.userActive = true;
        this.state.priority = 3;

        if (this.state.coreState === 'Sleeping') {
          this.state.coreState = 'Waking';
          this.state.expression = { primary: 'Surprised', secondary: 'Embarrassed', secondaryWeight: 0.4 };
          this.state.motion = 'greeting';
          effect.voiceId = 'evt_wake_up';
          effect.expression = this.state.expression;
          effect.motion = 'greeting';
          this.pokeTimes = [];
          this.state.pokeStreak = 0;
          break;
        }

        this.pokeTimes = [...this.pokeTimes.filter((t) => now - t < 5500), now];
        this.state.pokeStreak = this.pokeTimes.length;
        if (this.state.pokeStreak >= 4) {
          this.state.coreState = 'Annoyed';
          this.state.expression = { primary: 'Annoyed', secondary: 'Embarrassed', secondaryWeight: 0.35 };
          this.state.motion = 'shake_head';
          effect.voiceId = 'evt_poke_spam';
          effect.expression = this.state.expression;
          effect.motion = 'shake_head';
        } else {
          this.state.coreState = 'Observing';
          this.state.expression = { primary: 'Tsundere' };
          this.state.motion = 'hair_tuck';
          effect.voiceId = 'evt_poke_head';
          effect.expression = this.state.expression;
          effect.motion = 'hair_tuck';
        }
        break;
      }

      case 'USER_CLICK_BODY': {
        this.state.lastInteractionAt = now;
        this.state.userActive = true;
        this.state.priority = 3;
        if (this.state.coreState === 'Sleeping') {
          this.state.coreState = 'Waking';
          this.state.expression = { primary: 'Surprised' };
          this.state.motion = 'greeting';
          effect.voiceId = 'evt_wake_up';
          effect.expression = this.state.expression;
          break;
        }
        this.pokeTimes = [...this.pokeTimes.filter((t) => now - t < 5500), now];
        this.state.pokeStreak = this.pokeTimes.length;
        if (this.state.pokeStreak >= 5) {
          this.state.coreState = 'Annoyed';
          this.state.expression = { primary: 'Angry' };
          this.state.motion = 'arms_crossed';
          effect.voiceId = 'expr_angry';
        } else {
          const cycle: { expr: ExpressionName; voice: string; motion: string }[] = [
            { expr: 'Curious', voice: 'expr_curious', motion: 'look_user' },
            { expr: 'Smirk', voice: 'expr_smirk', motion: 'arms_crossed' },
            { expr: 'Smile', voice: 'expr_smile', motion: 'nod' },
            { expr: 'Thinking', voice: 'expr_thinking', motion: 'think' },
          ];
          const pick = cycle[(this.state.pokeStreak - 1) % cycle.length];
          this.state.coreState = 'Observing';
          this.state.expression = { primary: pick.expr };
          this.state.motion = pick.motion;
          effect.voiceId = pick.voice;
        }
        effect.expression = this.state.expression;
        effect.motion = this.state.motion;
        break;
      }

      case 'USER_DRAG_START':
        this.state.lastInteractionAt = now;
        this.state.coreState = 'Dragging';
        this.state.expression = { primary: 'Surprised', secondary: 'Embarrassed', secondaryWeight: 0.45 };
        this.state.priority = 3;
        effect.expression = this.state.expression;
        break;

      case 'USER_DRAG_END':
        this.state.lastInteractionAt = now;
        this.state.coreState = 'Idle';
        this.state.expression = { primary: 'Tsundere' };
        this.state.priority = 0;
        effect.expression = this.state.expression;
        break;

      case 'USER_SET_EXPRESSION':
        this.state.lastInteractionAt = now;
        this.state.expression = { ...event.blend };
        this.state.priority = 3;
        effect.expression = this.state.expression;
        break;

      case 'USER_SET_MOTION':
        this.state.lastInteractionAt = now;
        this.state.motion = event.motion;
        if (event.motion === 'sit_edge') this.state.coreState = 'Sitting';
        else if (event.motion === 'desk_sleep') this.state.coreState = 'Sleeping';
        else if (event.motion === 'laptop_work' || event.motion === 'read_notes' || event.motion === 'typing') {
          this.state.coreState = 'Working';
        } else if (event.motion === 'think') {
          this.state.coreState = 'Thinking';
        } else {
          this.state.coreState = 'Idle';
        }
        this.state.priority = 3;
        effect.motion = event.motion;
        break;

      case 'USER_TOGGLE_PROP': {
        this.state.lastInteractionAt = now;
        const exists = this.state.activeProps.includes(event.prop);
        const shouldEnable = event.enabled ?? !exists;
        if (shouldEnable && !exists) {
          this.state.activeProps = [...this.state.activeProps, event.prop];
          if (event.prop === 'dr_pepper') {
            this.state.expression = { primary: 'Happy' };
            this.state.motion = 'drink_dr_pepper';
            effect.voiceId = 'evt_dr_pepper';
          } else if (event.prop === 'phone') {
            this.state.expression = { primary: 'Curious' };
            this.state.motion = 'check_phone';
            effect.voiceId = 'evt_phone_call';
          } else if (event.prop === 'laptop') {
            this.state.coreState = 'Working';
            this.state.expression = { primary: 'Focused' };
            this.state.motion = 'laptop_work';
          } else if (event.prop === 'notebook') {
            this.state.coreState = 'Thinking';
            this.state.expression = { primary: 'Thinking' };
            this.state.motion = 'read_notes';
          }
          effect.expression = this.state.expression;
          effect.motion = this.state.motion;
        } else if (!shouldEnable && exists) {
          this.state.activeProps = this.state.activeProps.filter((p) => p !== event.prop);
        }
        break;
      }

      case 'SKIN_CHANGE_START':
        this.state.coreState = 'ChangingSkin';
        this.state.lastInteractionAt = now;
        break;

      case 'SKIN_CHANGE_DONE':
        this.state.skinId = event.skinId;
        this.state.coreState = 'Idle';
        this.state.expression = { primary: 'Embarrassed' };
        effect.voiceId = 'evt_skin_change';
        effect.expression = this.state.expression;
        break;

      case 'SPEAK_START':
        this.state.coreState = 'Talking';
        if (event.expression) {
          this.state.expression = { primary: event.expression };
          effect.expression = this.state.expression;
        }
        this.state.priority = Math.max(this.state.priority, 1) as PriorityLevel;
        break;

      case 'SPEAK_END':
        if (this.state.coreState === 'Talking') {
          this.state.coreState = this.state.agentStatus === 'working' ? 'Working' : 'Idle';
        }
        this.state.priority = 0;
        break;

      case 'AGENT_EVENT':
        this.state.agentStatus = event.status;
        this.state.priority = 2;
        if (event.status === 'working') {
          this.state.coreState = 'Working';
          this.state.expression = { primary: event.expression ?? 'Focused' };
          this.state.motion = event.motion ?? 'laptop_work';
          effect.voiceId = 'evt_agent_working';
        } else if (event.status === 'thinking') {
          this.state.coreState = 'Thinking';
          this.state.expression = { primary: event.expression ?? 'Thinking' };
          this.state.motion = event.motion ?? 'think';
        } else if (event.status === 'completed') {
          this.state.coreState = 'Idle';
          this.state.expression = { primary: event.expression ?? 'Smile' };
          this.state.motion = event.motion ?? 'nod';
          effect.voiceId = 'evt_agent_done';
        } else if (event.status === 'failed') {
          this.state.coreState = 'Annoyed';
          this.state.expression = { primary: event.expression ?? 'Confused' };
          this.state.motion = event.motion ?? 'shake_head';
          effect.voiceId = 'evt_agent_error';
        } else if (event.status === 'waiting') {
          this.state.coreState = 'Observing';
          this.state.expression = { primary: event.expression ?? 'Curious' };
          this.state.motion = event.motion ?? 'look_user';
        } else {
          this.state.coreState = 'Idle';
          this.state.expression = { primary: 'Neutral' };
          this.state.motion = 'idle';
          this.state.priority = 0;
        }
        effect.expression = this.state.expression;
        effect.motion = this.state.motion;
        break;

      case 'SET_STATE':
        this.state.coreState = event.state;
        if (event.state === 'Sleeping') {
          this.state.expression = { primary: 'Sleepy' };
          this.state.motion = 'desk_sleep';
        } else if (event.state === 'Sitting') {
          this.state.motion = 'sit_edge';
        } else if (event.state === 'Thinking') {
          this.state.expression = { primary: 'Thinking' };
          this.state.motion = 'think';
        } else if (event.state === 'Working') {
          this.state.expression = { primary: 'Focused' };
          this.state.motion = 'laptop_work';
        } else if (event.state === 'Idle') {
          this.state.expression = { primary: 'Neutral' };
          this.state.motion = 'idle';
        }
        effect.expression = this.state.expression;
        effect.motion = this.state.motion;
        break;

      case 'FULLSCREEN_CHANGE':
        this.state.fullscreenPaused = event.active;
        break;

      case 'IDLE_TICK': {
        const idleSec = (event.now - this.state.lastInteractionAt) / 1000;
        // Drift into Sleepy after 5 minutes, Sleeping after 8 minutes (only if Idle & no active Agent work)
        if (this.state.coreState === 'Idle' && this.state.agentStatus === 'idle') {
          if (idleSec > 480) {
            this.state.coreState = 'Sleeping';
            this.state.expression = { primary: 'Sleepy' };
            this.state.motion = 'desk_sleep';
            effect.expression = this.state.expression;
            effect.motion = 'desk_sleep';
          } else if (idleSec > 300 && this.state.expression.primary !== 'Sleepy') {
            this.state.expression = { primary: 'Sleepy' };
            this.state.motion = 'yawn';
            effect.expression = this.state.expression;
            effect.motion = 'yawn';
          } else if (event.now - this.lastAmbientAt > 26000 && this.state.priority === 0) {
            // Subtle calm ambient micro-variation with cooldown (never fidgets every few seconds!)
            this.lastAmbientAt = event.now;
            const ambientPool = ['idle', 'observe', 'hair_tuck', 'think', 'zone_out'];
            const nextMotion = ambientPool[Math.floor((event.now / 1000) % ambientPool.length)];
            this.state.motion = nextMotion;
            effect.motion = nextMotion;
          }
        }
        break;
      }
    }

    this.emit();
    return effect;
  }
}
