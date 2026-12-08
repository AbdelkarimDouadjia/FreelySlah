import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import AuthShell from "./AuthShell.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";

const ForgotPassword = () => {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await newRequest.post("/auth/forgot-password", { email }, { skipAuthRedirect: true });
      setSent(true);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter the email of your account and we will send you a link to choose a new password."
    >
      {sent ? (
        <div className="text-sm text-gray-700 bg-green-50 border border-green-200 rounded-lg p-4">
          If an account exists for <b>{email}</b>, a reset link is on its way. It is valid for 1 hour.
        </div>
      ) : (
        <form onSubmit={submit}>
          <input
            type="email"
            required
            className="form-input mb-4"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="btn-primary w-full" disabled={loading}>
            {loading ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
      <p className="text-sm text-center mt-6">
        <Link to="/login" className="text-[#0E9F6E] font-medium">
          Back to login
        </Link>
      </p>
    </AuthShell>
  );
};

export default ForgotPassword;
