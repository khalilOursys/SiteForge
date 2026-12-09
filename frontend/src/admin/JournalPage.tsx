import {
  ADMIN_ACTIONS,
  ADMIN_PAGE_SIZE,
  isAdminActionKind,
  type AdminActionKind,
} from '@siteforge/shared';
import { fetchActions } from './adminApi';
import {
  ACTION_TONES,
  actionDetails,
  actionLabel,
  actionTarget,
  formatDate,
  formatTime,
} from './format';
import { adminHref, AdminLink, navigate } from './router';
import {
  Badge,
  TableBox,
  EmptyLine,
  ErrorState,
  INPUT,
  Loading,
  PageHeader,
  Pagination,
  SearchBox,
  TD,
  TH,
  useLoad,
} from './ui';

const UUID = /^[0-9a-f-]{36}$/i;

/** « Journal des actions » (design screen 6): filters with visible labels, newest first. */
export function JournalPage({ params }: { params: URLSearchParams }) {
  const rawAction = params.get('action');
  const action: AdminActionKind | undefined = isAdminActionKind(rawAction) ? rawAction : undefined;
  const rawAdmin = params.get('admin') ?? '';
  const adminId = UUID.test(rawAdmin) ? rawAdmin : undefined;
  const target = params.get('target') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useLoad(
    () => fetchActions({ action, adminId, target: target || undefined, page }),
    [action, adminId, target, page],
  );
  // `useLoad` keeps the last answer while the next one loads, so the select keeps its admins.
  const admins = list.data?.admins ?? [];

  const go = (next: { action?: string; admin?: string; target?: string; page?: number }) =>
    navigate(
      adminHref('/journal', {
        action,
        admin: adminId,
        target,
        ...next,
        page: next.page ?? 1,
      }),
    );

  return (
    <>
      <PageHeader
        title="Journal des actions"
        subtitle="Connexions, fiches client ouvertes et actions des administrateurs. Le journal est conservé même après la purge d’un client."
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
          <label htmlFor="action-filter" className="text-[13px] font-semibold text-slate-900">
            Action
          </label>
          <select
            id="action-filter"
            value={action ?? ''}
            onChange={(event) => go({ action: event.target.value })}
            className={INPUT}
          >
            <option value="">Toutes les actions</option>
            {ADMIN_ACTIONS.map((kind) => (
              <option key={kind} value={kind}>
                {actionLabel(kind)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
          <label htmlFor="admin-filter" className="text-[13px] font-semibold text-slate-900">
            Administrateur
          </label>
          <select
            id="admin-filter"
            value={adminId ?? ''}
            onChange={(event) => go({ admin: event.target.value })}
            className={INPUT}
          >
            <option value="">Tous</option>
            {admins.map((admin) => (
              <option key={admin.id} value={admin.id}>
                {admin.email}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-[2_1_260px] flex-col gap-1.5">
          <label htmlFor="target-filter" className="text-[13px] font-semibold text-slate-900">
            Client ou site
          </label>
          <SearchBox
            id="target-filter"
            label="E-mail, nom, sous-domaine ou identifiant"
            value={target}
            className="flex-1"
            onSearch={(value) => go({ target: value })}
          />
        </div>
      </div>
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!list.data && list.loading && <Loading />}
      {list.data && (
        <>
          <TableBox label="Entrées du journal" busy={list.loading}>
            <table className="w-full min-w-[900px] border-collapse">
              <caption className="sr-only">
                Entrées du journal, de la plus récente à la plus ancienne
              </caption>
              <thead className="bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th scope="col" className={`${TH} rounded-tl-2xl`}>
                    Date
                  </th>
                  <th scope="col" className={TH}>
                    Administrateur
                  </th>
                  <th scope="col" className={TH}>
                    Action
                  </th>
                  <th scope="col" className={TH}>
                    Cible
                  </th>
                  <th scope="col" className={`${TH} rounded-tr-2xl`}>
                    Détails
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((entry) => {
                  const shown = actionTarget(entry);
                  return (
                    <tr key={entry.id} className="border-b border-slate-100 last:border-b-0">
                      <td className={TD}>
                        <span className="flex flex-col">
                          <span className="whitespace-nowrap text-slate-900">
                            {formatDate(entry.createdAt)}
                          </span>
                          <span className="text-xs text-slate-600">
                            {formatTime(entry.createdAt)}
                          </span>
                        </span>
                      </td>
                      <td className={`${TD} [overflow-wrap:anywhere] text-slate-700`}>
                        {entry.admin.email}
                      </td>
                      <td className={TD}>
                        <Badge tone={ACTION_TONES[entry.action] ?? 'slate'}>
                          {actionLabel(entry.action)}
                        </Badge>
                      </td>
                      <td className={TD}>
                        <span className="flex min-w-0 flex-col">
                          {entry.client && entry.clientId ? (
                            <AdminLink
                              href={adminHref(`/clients/${entry.clientId}`)}
                              className="inline-flex min-h-11 min-w-11 items-center font-semibold [overflow-wrap:anywhere] text-slate-900 hover:underline"
                            >
                              {shown.main}
                            </AdminLink>
                          ) : (
                            <span className="font-semibold [overflow-wrap:anywhere] text-slate-900">
                              {shown.main}
                            </span>
                          )}
                          {shown.note && (
                            <span className="text-xs [overflow-wrap:anywhere] text-slate-600">
                              {shown.note}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className={`${TD} [overflow-wrap:anywhere] text-slate-700`}>
                        {actionDetails(entry)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {list.data.items.length === 0 && <EmptyLine>Aucune entrée pour ce filtre.</EmptyLine>}
          </TableBox>
          <Pagination
            page={page}
            pageSize={ADMIN_PAGE_SIZE}
            total={list.data.total}
            noun={list.data.total > 1 ? 'entrées' : 'entrée'}
            previous="Plus récentes"
            next="Plus anciennes"
            onPage={(next) => go({ page: next })}
          />
        </>
      )}
    </>
  );
}
