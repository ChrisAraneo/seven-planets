import type { HudAction } from '@chris.araneo/cassette-canvas';
import {
  ACTION_TYPES,
  createAttackPlanetAction,
  createEndTurnAction,
  createUseInfluenceAction,
  DIFFICULTIES,
  dispatch,
  filterAlivePlayers,
  type GameState,
  getOwnedPlanets,
  getRocketCapacity,
  hasActionCard,
  INFLUENCE_TYPES,
  type InfluenceOptions,
  type InfluenceType,
  isUnderTruce,
  makeOffer,
  moveTroops,
  pickCard,
  type Planet,
  recruitTroops,
  resolveOffer,
  RESOURCE_TYPES,
  type ResourceType,
} from '@seven-planets/game';
import {
  assign,
  clamp,
  filter,
  find,
  findIndex,
  forEach,
  isEmpty,
  maxBy,
  noop,
  pickBy,
} from 'lodash-es';
import { match, P } from 'ts-pattern';

import {
  type ModalName,
  useEffectsStore,
  useIntentStore,
  useUiStore,
  useUnlocksStore,
} from '@/stores';
import { chain } from '@/utils/chain';
import { nullish } from '@/utils/p';

import { ACTION_REASON, type ActionKey } from '../labels';
import type { HudContext, IntentSnapshot } from '../types';
import { ACTIONS_WINDOW, toActionAvailability } from './actions';
import { COMMANDERS_WINDOW } from './commanders';
import { COMMS_WINDOW } from './comms';
import { HAND_WINDOW } from './hand';
import { HEADER_WINDOW } from './header';
import { ATTACK_WINDOW } from './modals/attack';
import { CONFIRM_WINDOW } from './modals/confirm';
import { DIFFICULTY_WINDOW } from './modals/difficulty';
import { GAME_OVER_WINDOW } from './modals/game-over';
import { HELP_WINDOW } from './modals/help';
import { INFLUENCE_WINDOW } from './modals/influence';
import { MOVE_WINDOW } from './modals/move';
import { OFFER_WINDOW } from './modals/offer';
import { RECRUIT_WINDOW } from './modals/recruit';
import { TRADE_WINDOW } from './modals/trade';
import { POOL_WINDOW, toPoolDescription, toPoolPickable } from './pool';

const HUMAN_ID = 0;
const NO_ID = -1;
const MIN_TROOPS = 1;
const NO_COUNT = 0;
const LEVEL_LOCKED = 'LEVEL LOCKED - WIN THE ONE BELOW IT';
const EMPTY_OFFER = 'THE OFFER IS EMPTY';
const NO_TRADE_CARD = 'YOU HAVE NO TRADE CARDS LEFT';
const PICK_PREFIX = 'pick-';
const DIFFICULTY_PREFIX = 'diff-';
const RECRUIT_PREFIX = 'recruit-';
const PLAY_PREFIX = 'play-';
const TARGET_PREFIX = 'target-';
const BACKGROUND_WINDOWS = new Set<string>([
  HEADER_WINDOW,
  COMMANDERS_WINDOW,
  COMMS_WINDOW,
  HAND_WINDOW,
  ACTIONS_WINDOW,
  POOL_WINDOW,
]);
const NEEDS_CARD_FIRST = 'CHOOSE A CARD FIRST';
const ACTION_KEYS: ActionKey[] = [
  'recruit',
  'attack',
  'move',
  'trade',
  'influence',
  'end',
];

const toSuffix = (widget: string, prefix: string): string | null =>
  match(widget.startsWith(prefix))
    .with(true, () => widget.slice(prefix.length))
    .otherwise(() => null);

const toCapacity = (state: GameState, planetId: number): number =>
  match(find(state.planets, (planet) => planet.id === planetId))
    .with(nullish, () => NO_COUNT)
    .otherwise((planet) => Math.min(getRocketCapacity(planet), planet.troops));

const toStrongestId = (planets: Planet[]): number =>
  maxBy(planets, (planet) => planet.troops)?.id ?? NO_ID;

const toRejection = (state: GameState, key: ActionKey): string =>
  match(state.isAwaitingAction && state.over === null)
    .with(false, () => ACTION_REASON.end)
    .otherwise(() => ACTION_REASON[key]);

const closeModalAndReset = (name: ModalName): void =>
  chain(useIntentStore())
    .tap(() => useUiStore().closeModal())
    .tap((intent) =>
      match(name)
        .with('attack', () => intent.resetAttack())
        .with('move', () => intent.resetMove())
        .with('trade', () => intent.resetTrade())
        .with('influence', () => intent.resetInfluence())
        .otherwise(noop),
    )
    .thru(noop)
    .value();

const prepareAttack = (state: GameState): void =>
  chain(getOwnedPlanets(state, state.players[HUMAN_ID]))
    .thru((owned) =>
      filter(
        owned,
        (planet) => planet.buildings.SILO > 0 && planet.troops >= MIN_TROOPS,
      ),
    )
    .tap((silos) =>
      chain(useIntentStore())
        .tap((intent) => intent.resetAttack())
        .tap((intent) => intent.setAttackSource(toStrongestId(silos)))
        .tap((intent) =>
          intent.setAttackTarget(
            find(
              state.planets,
              (planet) => planet.ownerId !== HUMAN_ID && !isUnderTruce(planet),
            )?.id ?? NO_ID,
          ),
        )
        .thru(noop)
        .value(),
    )
    .thru(noop)
    .value();

const prepareMove = (state: GameState): void =>
  chain(getOwnedPlanets(state, state.players[HUMAN_ID]))
    .thru((owned) => ({
      owned,
      fromId: toStrongestId(
        match(filter(owned, (planet) => planet.buildings.SPACEPORT > 0))
          .with([], () => owned)
          .otherwise((ported) => ported),
      ),
    }))
    .tap(({ owned, fromId }) =>
      chain(useIntentStore())
        .tap((intent) => intent.resetMove())
        .tap((intent) => intent.setMoveFrom(fromId))
        .tap((intent) =>
          intent.setMoveTo(
            find(owned, (planet) => planet.id !== fromId)?.id ?? NO_ID,
          ),
        )
        .thru(noop)
        .value(),
    )
    .thru(noop)
    .value();

const toPartners = (state: GameState) =>
  filter(filterAlivePlayers(state), (player) => !player.isHuman);

const prepareTrade = (state: GameState): void =>
  chain(useIntentStore())
    .tap((intent) => intent.resetTrade())
    .tap((intent) =>
      intent.setTradePartner(toPartners(state).at(NO_COUNT)?.id ?? NO_ID),
    )
    .thru(noop)
    .value();

const openAction = (state: GameState, key: Exclude<ActionKey, 'end'>): void =>
  chain(
    match(key)
      .with('attack', () => prepareAttack(state))
      .with('move', () => prepareMove(state))
      .with('trade', () => prepareTrade(state))
      .with('influence', () => useIntentStore().resetInfluence())
      .otherwise(noop),
  )
    .tap(() => useUiStore().openModal(key))
    .thru(noop)
    .value();

const routeActionButton = (state: GameState, key: ActionKey): void =>
  match(toActionAvailability(state)[key])
    .with(false, () => useIntentStore().setNote(toRejection(state, key)))
    .otherwise(() =>
      match(key)
        .with('end', () =>
          dispatch(createEndTurnAction({ playerId: HUMAN_ID })),
        )
        .otherwise((modalKey) => openAction(state, modalKey)),
    );

const routeHeader = (action: HudAction): void =>
  match(action.widget)
    .with('rules', () => useUiStore().openModal('help'))
    .with('fast', () =>
      chain(useEffectsStore())
        .tap((effects) => assign(effects, { isFastMode: !effects.isFastMode }))
        .thru(noop)
        .value(),
    )
    .with('new', () => useIntentStore().setConfirmingNewGame(true))
    .otherwise(noop);

const routeActions = (action: HudAction, context: HudContext): void =>
  match(find(ACTION_KEYS, (key) => key === action.widget))
    .with(nullish, noop)
    .otherwise((key) => routeActionButton(context.state, key));

const routePoolSelect = (action: HudAction, context: HudContext): void =>
  chain(Number(action.value))
    .thru((index) =>
      match(index >= NO_COUNT && index < context.state.pool.length)
        .with(true, () =>
          useIntentStore().setNote(toPoolDescription(context.state, index)),
        )
        .otherwise(noop),
    )
    .value();

const routePoolPick = (action: HudAction, context: HudContext): void =>
  match(toSuffix(action.widget, PICK_PREFIX))
    .with(nullish, noop)
    .otherwise((raw) =>
      chain(Number(raw))
        .thru((index) =>
          match(toPoolPickable(context.state)[index])
            .with(true, () => pickCard({ playerId: HUMAN_ID, index }))
            .otherwise(noop),
        )
        .value(),
    );

const routePool = (action: HudAction, context: HudContext): void =>
  match({ kind: action.kind, widget: action.widget })
    .with({ kind: 'SELECT', widget: 'cards' }, () =>
      routePoolSelect(action, context),
    )
    .otherwise(() => routePoolPick(action, context));

const routeDifficulty = (action: HudAction): void =>
  match(
    find(
      DIFFICULTIES,
      (def) => `${DIFFICULTY_PREFIX}${def.id}` === action.widget,
    ),
  )
    .with(nullish, noop)
    .otherwise((def) =>
      match(useUnlocksStore().isUnlocked(def.id))
        .with(true, () => useUiStore().chooseDifficulty(def.id))
        .otherwise(() => useIntentStore().setNote(LEVEL_LOCKED)),
    );

const routeRecruit = (action: HudAction): void =>
  match(toSuffix(action.widget, RECRUIT_PREFIX))
    .with(nullish, noop)
    .otherwise((raw) =>
      chain(useUiStore().closeModal())
        .thru(() =>
          recruitTroops({ playerId: HUMAN_ID, planetId: Number(raw) }),
        )
        .thru(noop)
        .value(),
    );

const routeAttack = (action: HudAction, context: HudContext): void =>
  chain(useIntentStore())
    .thru((intent) => ({ intent, snapshot: intent.snapshot() }))
    .thru(({ intent, snapshot }) =>
      match({ kind: action.kind, widget: action.widget })
        .with({ kind: 'SELECT', widget: 'sources' }, () =>
          chain(Number(action.value))
            .tap((id) => intent.setAttackSource(id))
            .tap((id) =>
              intent.setAttackTroops(
                clamp(
                  snapshot.attackTroops,
                  MIN_TROOPS,
                  Math.max(MIN_TROOPS, toCapacity(context.state, id)),
                ),
              ),
            )
            .thru(noop)
            .value(),
        )
        .with({ kind: 'SELECT', widget: 'targets' }, () =>
          intent.setAttackTarget(Number(action.value)),
        )
        .with({ widget: 'less' }, () => intent.stepAttackTroops(-MIN_TROOPS))
        .with({ widget: 'more' }, () =>
          match(
            snapshot.attackTroops <
              toCapacity(context.state, snapshot.attackSourceId),
          )
            .with(true, () => intent.stepAttackTroops(MIN_TROOPS))
            .otherwise(noop),
        )
        .with({ widget: 'all' }, () =>
          intent.setAttackTroops(
            Math.max(
              MIN_TROOPS,
              toCapacity(context.state, snapshot.attackSourceId),
            ),
          ),
        )
        .with({ widget: 'launch' }, () =>
          match(
            snapshot.attackTargetId >= NO_COUNT &&
              toCapacity(context.state, snapshot.attackSourceId) >= MIN_TROOPS,
          )
            .with(true, () =>
              chain(
                dispatch(
                  createAttackPlanetAction({
                    playerId: HUMAN_ID,
                    sourceId: snapshot.attackSourceId,
                    targetId: snapshot.attackTargetId,
                    troops: snapshot.attackTroops,
                  }),
                ),
              )
                .tap(() => closeModalAndReset('attack'))
                .thru(noop)
                .value(),
            )
            .otherwise(noop),
        )
        .otherwise(noop),
    )
    .value();

const routeMove = (action: HudAction, context: HudContext): void =>
  chain(useIntentStore())
    .thru((intent) => ({ intent, snapshot: intent.snapshot() }))
    .thru(({ intent, snapshot }) =>
      match({ kind: action.kind, widget: action.widget })
        .with({ kind: 'SELECT', widget: 'sources' }, () =>
          chain(Number(action.value))
            .tap((id) => intent.setMoveFrom(id))
            .tap((id) =>
              match(snapshot.moveToId === id)
                .with(true, () =>
                  intent.setMoveTo(
                    find(
                      getOwnedPlanets(
                        context.state,
                        context.state.players[HUMAN_ID],
                      ),
                      (planet) => planet.id !== id,
                    )?.id ?? NO_ID,
                  ),
                )
                .otherwise(noop),
            )
            .tap((id) =>
              intent.setMoveTroops(
                clamp(
                  snapshot.moveTroops,
                  MIN_TROOPS,
                  Math.max(MIN_TROOPS, toCapacity(context.state, id)),
                ),
              ),
            )
            .thru(noop)
            .value(),
        )
        .with({ kind: 'SELECT', widget: 'dests' }, () =>
          intent.setMoveTo(Number(action.value)),
        )
        .with({ widget: 'less' }, () => intent.stepMoveTroops(-MIN_TROOPS))
        .with({ widget: 'more' }, () =>
          match(
            snapshot.moveTroops <
              toCapacity(context.state, snapshot.moveFromId),
          )
            .with(true, () => intent.stepMoveTroops(MIN_TROOPS))
            .otherwise(noop),
        )
        .with({ widget: 'all' }, () =>
          intent.setMoveTroops(
            Math.max(
              MIN_TROOPS,
              toCapacity(context.state, snapshot.moveFromId),
            ),
          ),
        )
        .with({ widget: 'go' }, () =>
          match(
            toCapacity(context.state, snapshot.moveFromId) >= MIN_TROOPS &&
              snapshot.moveToId >= NO_COUNT,
          )
            .with(true, () =>
              chain(
                moveTroops({
                  playerId: HUMAN_ID,
                  fromId: snapshot.moveFromId,
                  toId: snapshot.moveToId,
                  troops: snapshot.moveTroops,
                }),
              )
                .tap(() => closeModalAndReset('move'))
                .thru(noop)
                .value(),
            )
            .otherwise(noop),
        )
        .otherwise(noop),
    )
    .value();

interface TradeStep {
  readonly type: ResourceType;
  readonly isGive: boolean;
  readonly delta: number;
}

const toTradeStep = (widget: string): TradeStep | null =>
  chain(widget.split('-'))
    .thru(([side, type, direction]) => ({
      type: find(RESOURCE_TYPES, (resource) => resource === type),
      isGive: side === 'give',
      isStep: direction === 'more' || direction === 'less',
      delta: match(direction)
        .with('more', () => MIN_TROOPS)
        .otherwise(() => -MIN_TROOPS),
    }))
    .thru(({ type, isGive, isStep, delta }) =>
      match({ type, isStep })
        .with({ type: nullish }, () => null)
        .with({ isStep: false }, () => null)
        .otherwise(() =>
          match(type)
            .with(nullish, () => null)
            .otherwise((found) => ({ type: found, isGive, delta })),
        ),
    )
    .value();

const toPartnerHand = (
  context: HudContext,
  intent: IntentSnapshot,
  type: ResourceType,
): number =>
  context.state.players[intent.tradePartnerId]?.hand[type] ?? NO_COUNT;

const stepTrade = (context: HudContext, step: TradeStep): void =>
  chain({ intent: useIntentStore(), snapshot: useIntentStore().snapshot() })
    .thru(({ intent, snapshot }) =>
      match(step.isGive)
        .with(true, () =>
          intent.setTradeGive(
            step.type,
            clamp(
              snapshot.tradeGive[step.type] + step.delta,
              NO_COUNT,
              context.state.players[HUMAN_ID].hand[step.type],
            ),
          ),
        )
        .otherwise(() =>
          intent.setTradeGet(
            step.type,
            clamp(
              snapshot.tradeGet[step.type] + step.delta,
              NO_COUNT,
              toPartnerHand(context, snapshot, step.type),
            ),
          ),
        ),
    )
    .value();

const cyclePartner = (context: HudContext, direction: number): void =>
  chain(toPartners(context.state))
    .thru((partners) => ({
      partners,
      index: findIndex(
        partners,
        (player) => player.id === useIntentStore().tradePartnerId,
      ),
    }))
    .thru(({ partners, index }) =>
      match(partners.length > NO_COUNT)
        .with(false, noop)
        .otherwise(() =>
          chain(
            partners[(index + direction + partners.length) % partners.length],
          )
            .tap((partner) => useIntentStore().setTradePartner(partner.id))
            .tap((partner) =>
              forEach(RESOURCE_TYPES, (type) =>
                useIntentStore().setTradeGet(
                  type,
                  Math.min(useIntentStore().tradeGet[type], partner.hand[type]),
                ),
              ),
            )
            .thru(noop)
            .value(),
        ),
    )
    .value();

const sendOffer = (context: HudContext): void =>
  chain(useIntentStore().snapshot())
    .thru((snapshot) => ({
      snapshot,
      gives: pickBy<number>(snapshot.tradeGive, (amount) => amount > NO_COUNT),
      gets: pickBy<number>(snapshot.tradeGet, (amount) => amount > NO_COUNT),
    }))
    .thru(({ snapshot, gives, gets }) =>
      match({
        isEmpty: isEmpty(gives) && isEmpty(gets),
        hasTradeCard: hasActionCard(context.state.players[HUMAN_ID], 'TRADE'),
        hasPartner: snapshot.tradePartnerId >= NO_COUNT,
      })
        .with({ hasPartner: false }, noop)
        .with({ isEmpty: true }, () => useIntentStore().setNote(EMPTY_OFFER))
        .with({ hasTradeCard: false }, () =>
          useIntentStore().setNote(NO_TRADE_CARD),
        )
        .otherwise(() =>
          chain(
            makeOffer({
              playerId: HUMAN_ID,
              partnerId: snapshot.tradePartnerId,
              gives,
              gets,
            }),
          )
            .tap(() => closeModalAndReset('trade'))
            .thru(noop)
            .value(),
        ),
    )
    .value();

const routeTrade = (action: HudAction, context: HudContext): void =>
  match(action.widget)
    .with('partner-prev', () => cyclePartner(context, -MIN_TROOPS))
    .with('partner-next', () => cyclePartner(context, MIN_TROOPS))
    .with('clear', () => useIntentStore().clearTrade())
    .with('send', () => sendOffer(context))
    .otherwise((widget) =>
      match(toTradeStep(widget))
        .with(nullish, noop)
        .otherwise((step) => stepTrade(context, step)),
    );

const playInfluence = (type: InfluenceType, options: InfluenceOptions): void =>
  chain(closeModalAndReset('influence'))
    .thru(() =>
      dispatch(createUseInfluenceAction({ playerId: HUMAN_ID, type, options })),
    )
    .thru(noop)
    .value();

const chooseInfluenceCard = (type: InfluenceType): void =>
  match(type)
    .with('COUP', () =>
      chain(useIntentStore())
        .tap((intent) => intent.setInfluenceCard('COUP'))
        .tap((intent) => intent.setInfluenceView('coup'))
        .thru(noop)
        .value(),
    )
    .with('STEAL_ACTION', () =>
      chain(useIntentStore())
        .tap((intent) => intent.setInfluenceCard('STEAL_ACTION'))
        .tap((intent) => intent.setInfluenceView('steal'))
        .thru(noop)
        .value(),
    )
    .otherwise(() => playInfluence(type, {}));

const routeSteal = (widget: string, context: HudContext): void =>
  chain(widget.split('-'))
    .thru(([prefix, playerId, card]) => ({
      isSteal: prefix === 'steal',
      target: context.state.players[Number(playerId)],
      cardType: find(ACTION_TYPES, (type) => type === card),
    }))
    .thru(({ isSteal, target, cardType }) =>
      match({ isSteal, cardType })
        .with({ isSteal: false }, noop)
        .with({ cardType: nullish }, noop)
        .otherwise(({ cardType: card }) =>
          playInfluence('STEAL_ACTION', { target, cardType: card }),
        ),
    )
    .value();

const routeInfluenceClick = (widget: string, context: HudContext): void =>
  match({
    play: toSuffix(widget, PLAY_PREFIX),
    target: toSuffix(widget, TARGET_PREFIX),
  })
    .with({ play: P.string }, ({ play }) =>
      match(find(INFLUENCE_TYPES, (type) => type === play))
        .with(nullish, noop)
        .otherwise((type) => chooseInfluenceCard(type)),
    )
    .with({ target: P.string }, ({ target }) =>
      playInfluence('COUP', { planet: context.state.planets[Number(target)] }),
    )
    .otherwise(() => routeSteal(widget, context));

const routeInfluencePick = (): void =>
  chain(useIntentStore())
    .thru((intent) =>
      match(intent.influenceCard)
        .with('COUP', () => intent.setInfluenceView('coup'))
        .with('STEAL_ACTION', () => intent.setInfluenceView('steal'))
        .otherwise(() =>
          chain(intent)
            .tap(() => intent.setInfluenceView('main'))
            .tap(() => intent.setNote(NEEDS_CARD_FIRST))
            .thru(noop)
            .value(),
        ),
    )
    .value();

const routeInfluence = (action: HudAction, context: HudContext): void =>
  match(action.kind)
    .with('TAB', () =>
      match(action.value)
        .with('main', () =>
          chain(useIntentStore())
            .tap((intent) => intent.setInfluenceView('main'))
            .tap((intent) => intent.setInfluenceCard(null))
            .thru(noop)
            .value(),
        )
        .with('pick', routeInfluencePick)
        .otherwise(noop),
    )
    .with('CLICK', () => routeInfluenceClick(action.widget, context))
    .otherwise(noop);

const routeOffer = (action: HudAction): void =>
  match(action.widget)
    .with('accept', () =>
      resolveOffer({ playerId: HUMAN_ID, isAccepted: true }),
    )
    .with('decline', () =>
      resolveOffer({ playerId: HUMAN_ID, isAccepted: false }),
    )
    .otherwise(noop);

const routeConfirm = (action: HudAction): void =>
  match(action.widget)
    .with('yes', () => useUiStore().restartGame())
    .with('no', () => useIntentStore().setConfirmingNewGame(false))
    .otherwise(noop);

const routeClose = (action: HudAction): void =>
  match(action.window)
    .with(HELP_WINDOW, () => useUiStore().closeModal())
    .with(RECRUIT_WINDOW, () => closeModalAndReset('recruit'))
    .with(ATTACK_WINDOW, () => closeModalAndReset('attack'))
    .with(MOVE_WINDOW, () => closeModalAndReset('move'))
    .with(TRADE_WINDOW, () => closeModalAndReset('trade'))
    .with(INFLUENCE_WINDOW, () => closeModalAndReset('influence'))
    .with(CONFIRM_WINDOW, () => useIntentStore().setConfirmingNewGame(false))
    .otherwise(noop);

const routeClick = (action: HudAction, context: HudContext): void =>
  match(action.window)
    .with(HEADER_WINDOW, () => routeHeader(action))
    .with(ACTIONS_WINDOW, () => routeActions(action, context))
    .with(POOL_WINDOW, () => routePool(action, context))
    .with(DIFFICULTY_WINDOW, () => routeDifficulty(action))
    .with(GAME_OVER_WINDOW, () => useUiStore().restartGame())
    .with(HELP_WINDOW, () => useUiStore().closeModal())
    .with(CONFIRM_WINDOW, () => routeConfirm(action))
    .with(RECRUIT_WINDOW, () => routeRecruit(action))
    .with(ATTACK_WINDOW, () => routeAttack(action, context))
    .with(MOVE_WINDOW, () => routeMove(action, context))
    .with(TRADE_WINDOW, () => routeTrade(action, context))
    .with(OFFER_WINDOW, () => routeOffer(action))
    .otherwise(noop);

const isModalOnScreen = ({
  difficulty,
  isConfirmingNewGame,
  modal,
  state,
}: HudContext): boolean =>
  difficulty === null ||
  state.over !== null ||
  isConfirmingNewGame ||
  modal !== null ||
  state.pendingOffer?.toId === HUMAN_ID;

const isBlockedByModal = (action: HudAction, context: HudContext): boolean =>
  (action.kind === 'CLICK' || action.kind === 'SELECT') &&
  BACKGROUND_WINDOWS.has(action.window) &&
  isModalOnScreen(context);

const dispatchAction = (action: HudAction, context: HudContext): void =>
  match(action.kind)
    .with('CLOSE', () => routeClose(action))
    .with('TAB', () =>
      match(action.window)
        .with(INFLUENCE_WINDOW, () => routeInfluence(action, context))
        .otherwise(noop),
    )
    .otherwise(() =>
      match(action.window)
        .with(INFLUENCE_WINDOW, () => routeInfluence(action, context))
        .otherwise(() => routeClick(action, context)),
    );

const routeAction = (action: HudAction, context: HudContext): void =>
  match(isBlockedByModal(action, context))
    .with(true, noop)
    .otherwise(() => dispatchAction(action, context));

/** Routes everything the HUD reported to the same engine calls the DOM UI made. */
export const routeHudActions = (
  actions: readonly HudAction[],
  context: HudContext,
): void => {
  forEach(actions, (action) => routeAction(action, context));
};

/** Escape closes the top modal, or else the new-game confirmation. */
export const routeEscape = (): void =>
  match(useUiStore().modal)
    .with(nullish, () => useIntentStore().setConfirmingNewGame(false))
    .otherwise((name) => closeModalAndReset(name));
