import type { InfluenceType, ResourceType } from '@seven-planets/game';
import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { IntentSnapshot } from '@/render/types';

const NO_ID = -1;
const MIN_TROOPS = 1;
const MIN_AMOUNT = 0;

type InfluenceView = 'main' | 'coup' | 'steal';

const emptyAmounts = (): Record<ResourceType, number> => ({
  ORE: 0,
  CRYSTAL: 0,
  ENERGY: 0,
  SPICE: 0,
  RELIC: 0,
});

const createTroopIntent = () => {
  const sourceId = ref(NO_ID);
  const targetId = ref(NO_ID);
  const troops = ref(MIN_TROOPS);

  const setSource = (id: number): void => {
    sourceId.value = id;
  };
  const setTarget = (id: number): void => {
    targetId.value = id;
  };
  const setTroops = (amount: number): void => {
    troops.value = Math.max(MIN_TROOPS, amount);
  };
  const stepTroops = (delta: number): void => setTroops(troops.value + delta);
  const reset = (): void => {
    sourceId.value = NO_ID;
    targetId.value = NO_ID;
    troops.value = MIN_TROOPS;
  };

  return {
    sourceId,
    targetId,
    troops,
    setSource,
    setTarget,
    setTroops,
    stepTroops,
    reset,
  };
};

const createTradeIntent = () => {
  const partnerId = ref(NO_ID);
  const give = ref<Record<ResourceType, number>>(emptyAmounts());
  const get = ref<Record<ResourceType, number>>(emptyAmounts());

  const setPartner = (id: number): void => {
    partnerId.value = id;
  };
  const setGive = (type: ResourceType, amount: number): void => {
    give.value = { ...give.value, [type]: Math.max(MIN_AMOUNT, amount) };
  };
  const setGet = (type: ResourceType, amount: number): void => {
    get.value = { ...get.value, [type]: Math.max(MIN_AMOUNT, amount) };
  };
  const clear = (): void => {
    give.value = emptyAmounts();
    get.value = emptyAmounts();
  };
  const reset = (): void => {
    partnerId.value = NO_ID;
    clear();
  };

  return {
    partnerId,
    give,
    get,
    setPartner,
    setGive,
    setGet,
    clear,
    reset,
  };
};

const createInfluenceIntent = () => {
  const view = ref<InfluenceView>('main');
  const card = ref<InfluenceType | null>(null);

  const setView = (next: InfluenceView): void => {
    view.value = next;
  };
  const setCard = (next: InfluenceType | null): void => {
    card.value = next;
  };
  const reset = (): void => {
    view.value = 'main';
    card.value = null;
  };

  return { view, card, setView, setCard, reset };
};

const createNoteIntent = () => {
  const note = ref('');
  const setNote = (text: string): void => {
    note.value = text;
  };

  return { note, setNote };
};

const createConfirmIntent = () => {
  const isConfirmingNewGame = ref(false);
  const setConfirmingNewGame = (isConfirming: boolean): void => {
    isConfirmingNewGame.value = isConfirming;
  };

  return { isConfirmingNewGame, setConfirmingNewGame };
};

interface IntentSlices {
  readonly attack: ReturnType<typeof createTroopIntent>;
  readonly move: ReturnType<typeof createTroopIntent>;
  readonly trade: ReturnType<typeof createTradeIntent>;
  readonly influence: ReturnType<typeof createInfluenceIntent>;
  readonly note: string;
}

const toSnapshot = ({
  attack,
  move,
  trade,
  influence,
  note,
}: IntentSlices): IntentSnapshot => ({
  attackSourceId: attack.sourceId.value,
  attackTargetId: attack.targetId.value,
  attackTroops: attack.troops.value,
  moveFromId: move.sourceId.value,
  moveToId: move.targetId.value,
  moveTroops: move.troops.value,
  tradePartnerId: trade.partnerId.value,
  tradeGive: trade.give.value,
  tradeGet: trade.get.value,
  influenceView: influence.view.value,
  influenceCard: influence.card.value,
  note,
});

export const useIntentStore = defineStore('intent', () => {
  const attack = createTroopIntent();
  const move = createTroopIntent();
  const trade = createTradeIntent();
  const influence = createInfluenceIntent();
  const { note, setNote } = createNoteIntent();
  const { isConfirmingNewGame, setConfirmingNewGame } = createConfirmIntent();

  const snapshot = (): IntentSnapshot =>
    toSnapshot({ attack, move, trade, influence, note: note.value });

  return {
    attackSourceId: attack.sourceId,
    attackTargetId: attack.targetId,
    attackTroops: attack.troops,
    setAttackSource: attack.setSource,
    setAttackTarget: attack.setTarget,
    setAttackTroops: attack.setTroops,
    stepAttackTroops: attack.stepTroops,
    resetAttack: attack.reset,
    moveFromId: move.sourceId,
    moveToId: move.targetId,
    moveTroops: move.troops,
    setMoveFrom: move.setSource,
    setMoveTo: move.setTarget,
    setMoveTroops: move.setTroops,
    stepMoveTroops: move.stepTroops,
    resetMove: move.reset,
    tradePartnerId: trade.partnerId,
    tradeGive: trade.give,
    tradeGet: trade.get,
    setTradePartner: trade.setPartner,
    setTradeGive: trade.setGive,
    setTradeGet: trade.setGet,
    clearTrade: trade.clear,
    resetTrade: trade.reset,
    influenceView: influence.view,
    influenceCard: influence.card,
    setInfluenceView: influence.setView,
    setInfluenceCard: influence.setCard,
    resetInfluence: influence.reset,
    note,
    setNote,
    isConfirmingNewGame,
    setConfirmingNewGame,
    snapshot,
  };
});
