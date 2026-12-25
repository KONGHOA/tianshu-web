import { computed, ref } from 'vue';
import { fetchMyStdApprovalAuth, fetchStdOverview, fetchStdQuarantineStats } from '@/service/api/governance';
import { useDict } from '@/hooks/business/dict';

const overviewLoading = ref(false);
const overview = ref<Api.GovernanceStandard.StdOverview | null>(null);
const qtnStats = ref<Api.GovernanceStandard.StdQuarantineStats | null>(null);
const userAuth = ref<Api.GovernanceStandard.StdUserApprovalAuth | null>(null);

let inflightPromise: Promise<void> | null = null;
let loadedOnce = false;

export function useStandardDicts() {
  useDict('gov_std_status');
  useDict('gov_std_data_type');
  useDict('gov_std_rep_term');
}

export function useStandardContext() {
  const hasApprovalPower = computed(() => Boolean(userAuth.value && userAuth.value.approvalRoles.length > 0));
  const openQuarantineCount = computed(
    () => (qtnStats.value?.openDirtyCount ?? 0) + (qtnStats.value?.openRawPendingCount ?? 0)
  );

  async function refreshStandardContext(force = true) {
    if (!force && loadedOnce) return;
    if (inflightPromise) return inflightPromise;

    overviewLoading.value = true;
    inflightPromise = (async () => {
      try {
        const [ovRes, qtRes, authRes] = await Promise.all([
          fetchStdOverview(),
          fetchStdQuarantineStats(),
          fetchMyStdApprovalAuth()
        ]);
        if (!ovRes.error && ovRes.data) overview.value = ovRes.data;
        if (!qtRes.error && qtRes.data) qtnStats.value = qtRes.data;
        if (!authRes.error && authRes.data) userAuth.value = authRes.data;
        loadedOnce = true;
      } finally {
        overviewLoading.value = false;
        inflightPromise = null;
      }
    })();

    return inflightPromise;
  }

  return {
    overviewLoading,
    overview,
    qtnStats,
    userAuth,
    hasApprovalPower,
    openQuarantineCount,
    refreshStandardContext
  };
}
