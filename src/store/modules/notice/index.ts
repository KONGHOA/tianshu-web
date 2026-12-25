import { reactive } from 'vue';
import { defineStore } from 'pinia';
import { SetupStoreId } from '@/enum';
import type { NoticeSeverity } from '@/utils/sse-message';

export interface NoticeItem {
  eventId?: string | number;
  title?: string;
  severity?: NoticeSeverity;
  category?: string;
  jobId?: string | number | null;
  read: boolean;
  message: string;
  time: string;
}

const MAX_NOTICES = 100;

export const useNoticeStore = defineStore(SetupStoreId.Notice, () => {
  const state: { notices: NoticeItem[] } = reactive({
    notices: []
  });

  const addNotice = (notice: NoticeItem) => {
    if (notice.eventId !== undefined && notice.eventId !== null) {
      const targetId = String(notice.eventId);
      const dupIdx = state.notices.findIndex(item => item.eventId !== undefined && String(item.eventId) === targetId);
      if (dupIdx !== -1) {
        state.notices.splice(dupIdx, 1);
      }
    }
    state.notices.unshift(notice);
    if (state.notices.length > MAX_NOTICES) {
      state.notices.length = MAX_NOTICES;
    }
  };

  const removeNotice = (notice: NoticeItem) => {
    const idx = state.notices.indexOf(notice);
    if (idx !== -1) {
      state.notices.splice(idx, 1);
    }
  };

  const readNotice = (notice: NoticeItem) => {
    const idx = state.notices.indexOf(notice);
    if (idx !== -1) {
      state.notices[idx].read = true;
    }
  };

  // 实现全部已读
  const readAll = () => {
    state.notices.forEach(item => {
      item.read = true;
    });
  };

  const clearNotice = () => {
    state.notices = [];
  };

  return {
    state,
    addNotice,
    removeNotice,
    readNotice,
    readAll,
    clearNotice
  };
});
