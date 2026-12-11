/* What every Studio page rendered around its content: Plasmic's antd theme
   (the "antd5 hostless" config provider with the project's default text
   style: Inter 16px, black) and the two page wrappers. */

import { ConfigProvider } from 'antd';
import { SHELL_ROOT_CLASSES } from './AppShell';

export const STUDIO_ANTD_THEME = {
  token: {
    colorTextBase: '#000000',
    colorPrimary: '#1677ff',
    colorSuccess: '#52c41a',
    colorWarning: '#faad14',
    colorError: '#ff4d4f',
    colorInfo: '#1677ff',
    colorBgBase: '#ffffff',
    fontFamily: '"Inter", sans-serif',
    fontSize: 16,
    lineWidth: 1,
    borderRadius: 6,
    controlHeight: 32,
    sizeUnit: 4,
    sizeStep: 4,
  },
};

export default function PageRoot({ className, children }) {
  return (
    <ConfigProvider theme={STUDIO_ANTD_THEME}>
      <div className="plasmic_page_wrapper">
        <style>{'body { margin: 0; }'}</style>
        <div className={`all ${SHELL_ROOT_CLASSES} ${className || ''}`}>{children}</div>
      </div>
    </ConfigProvider>
  );
}
