/* antd Tabs the way Plasmic's "antd5 Tabs" wrapper rendered them, so pages
   built with it in Studio look and switch the same. */

import { useMemo } from 'react';
import { Tabs } from 'antd';

export default function StudioTabs({
  items,
  animated = true,
  animateTabBar = true,
  animateTabContent = false,
  sticky,
  stickyOffset,
  tabBarBackground,
  className = '',
  tabPosition = 'top',
  ...rest
}) {
  const animation = useMemo(
    () => (animated ? { inkBar: animateTabBar, tabPane: animateTabContent } : false),
    [animated, animateTabBar, animateTabContent],
  );
  return (
    <Tabs
      className={className}
      tabPlacement={tabPosition}
      renderTabBar={
        sticky && tabPosition === 'top'
          ? (props, DefaultTabBar) => (
              <div style={{ zIndex: 1, position: 'sticky', top: stickyOffset || 0 }}>
                <DefaultTabBar {...props} style={{ backgroundColor: tabBarBackground }} />
              </div>
            )
          : undefined
      }
      animated={animation}
      items={items}
      {...rest}
    />
  );
}
