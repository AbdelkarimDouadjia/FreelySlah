import { useNavigate } from "react-router-dom";
import { useSocket } from "../../context/SocketContext.jsx";
import { Container, EmptyState, PageHeader } from "../../components/ui";
import { timeAgo } from "../../utils/format";

const ICON = { order: "📦", proposal: "📝", message: "💬", review: "⭐", payment: "💳", system: "⚙️", news: "📰", withdrawal: "🏦" };

const Notifications = () => {
  const { notifications, unread, markAllRead, markRead, clearAll } = useSocket();
  const navigate = useNavigate();
  return (
    <Container className="py-10 max-w-3xl">
      <PageHeader
        title="Notifications"
        subtitle={unread ? `${unread} unread` : "You're all caught up."}
        actions={
          notifications.length > 0 && (
            <>
              {unread > 0 && <button className="btn-outline" onClick={markAllRead}>Mark all read</button>}
              <button className="btn-outline" onClick={clearAll}>Clear all</button>
            </>
          )
        }
      />
      {notifications.length === 0 ? (
        <EmptyState title="No notifications" text="Order updates, proposals and messages will appear here." />
      ) : (
        <ul className="bg-white border border-[#E9E9E9] rounded-2xl divide-y">
          {notifications.map((n) => (
            <li key={n._id}>
              <button
                className={`w-full text-left flex gap-4 p-4 hover:bg-gray-50 ${n.read ? "" : "bg-green-50"}`}
                onClick={async () => {
                  await markRead(n._id).catch(() => {});
                  if (n.link) navigate(n.link);
                }}
              >
                <span className="text-2xl">{ICON[n.type] || "🔔"}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium">{n.title}</span>
                  {n.message && <span className="block text-sm text-gray-600">{n.message}</span>}
                  <span className="block text-xs text-gray-400 mt-1">{timeAgo(n.createdAt)}</span>
                </span>
                {!n.read && <span className="w-2.5 h-2.5 rounded-full bg-[#5BBB7B] mt-2" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
};

export default Notifications;
