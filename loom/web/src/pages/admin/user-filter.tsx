import { Link } from "@tanstack/react-router";

export function UserFilter({ user, to }: { user: string; to: "/admin/keys" | "/admin/logs" | "/admin/ledger" }) {
  return (
    <p className="bg-indigo-soft w-fit rounded-md px-3 py-2">
      只显示用户 {user}
      <Link to={to} search={{}} className="text-indigo ml-3 font-medium">
        显示全部
      </Link>
    </p>
  );
}
