import { Component } from "react";
import { tr } from "./locale";
import { AuthHeader, Button, Panel } from "./ui";

export class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="auth">
        <AuthHeader />
        <Panel>
          <h1>{tr("Không thể hiển thị trang này")}</h1>
          <p className="intro">
            {tr(
              "Dữ liệu đã lưu vẫn được giữ nguyên. Hãy tải lại trang để tiếp tục.",
            )}
          </p>
          <div className="actions">
            <Button onClick={() => window.location.reload()}>
              {tr("Tải lại trang")}
            </Button>
            <a href="/">{tr("Về trang chủ")}</a>
          </div>
        </Panel>
      </main>
    );
  }
}
