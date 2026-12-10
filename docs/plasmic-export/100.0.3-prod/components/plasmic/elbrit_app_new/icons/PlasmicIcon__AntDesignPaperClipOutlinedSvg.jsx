/* eslint-disable */
/* tslint:disable */
// @ts-nocheck
/* prettier-ignore-start */
import React from "react";
import { classNames } from "@plasmicapp/react-web";

export function AntDesignPaperClipOutlinedSvgIcon(props) {
  const { className, style, title, ...restProps } = props;
  return (
    <svg
      xmlns={"http://www.w3.org/2000/svg"}
      fill={"none"}
      viewBox={"0 0 8 8"}
      height={"1em"}
      className={classNames("plasmic-default__svg", className)}
      style={style}
      {...restProps}
    >
      {title && <title>{title}</title>}

      <path
        fill={"currentColor"}
        d={
          "M5.697 1.437a1.77 1.77 0 0 0-2.498 0L1.291 3.344a.07.07 0 0 0-.019.047q0 .027.019.046l.27.27a.066.066 0 0 0 .093 0l1.908-1.906c.237-.237.552-.367.886-.367.335 0 .65.13.887.367.236.236.367.552.367.886 0 .335-.13.649-.367.886L3.39 5.517l-.315.315a.756.756 0 0 1-1.068-1.068l1.929-1.928a.26.26 0 0 1 .182-.075q.107.002.181.075a.255.255 0 0 1 0 .362L2.722 4.774a.07.07 0 0 0-.019.047q0 .027.02.046l.27.27a.066.066 0 0 0 .092 0l1.576-1.576a.765.765 0 0 0 0-1.088c-.3-.3-.789-.3-1.09 0l-.186.188-1.742 1.74a1.26 1.26 0 0 0-.371.898 1.267 1.267 0 0 0 2.165.896l2.26-2.26c.333-.333.517-.777.517-1.248 0-.473-.184-.916-.517-1.25"
        }
      ></path>
    </svg>
  );
}

export default AntDesignPaperClipOutlinedSvgIcon;
/* prettier-ignore-end */
