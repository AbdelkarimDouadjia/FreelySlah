import PropTypes from "prop-types";
import { EmptyState, ErrorState, Spinner } from "./ui";
import { t } from "../i18n";

/** Simple responsive table for "manage my …" pages. columns: [{ key, label, render, className }] */
const ManageTable = ({ query, rows, columns, empty }) => {
  if (query.isLoading) return <Spinner />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!rows.length) return empty || <EmptyState title={t("Nothing here yet")} />;
  return (
    <div className="bg-white border border-[#E9E9E9] rounded-2xl overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-start text-gray-500 border-b">
            {columns.map((c) => (
              <th key={c.key} className={`px-4 py-3 font-medium whitespace-nowrap ${c.className || ""}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r._id} className="border-b last:border-0 hover:bg-gray-50">
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-3 align-middle ${c.className || ""}`}>
                  {c.render ? c.render(r) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
ManageTable.propTypes = { query: PropTypes.object, rows: PropTypes.array, columns: PropTypes.array, empty: PropTypes.node };
export default ManageTable;
