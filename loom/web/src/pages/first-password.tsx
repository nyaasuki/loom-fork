import { PasswordForm } from "./password-form";
import { SignedOutPage } from "./login";

export function FirstPassword() {
  return (
    <SignedOutPage title="设置你自己的密码">
      <p className="text-muted mb-5">当前密码由管理员设置，修改后才能进入控制台。</p>
      <PasswordForm />
    </SignedOutPage>
  );
}
