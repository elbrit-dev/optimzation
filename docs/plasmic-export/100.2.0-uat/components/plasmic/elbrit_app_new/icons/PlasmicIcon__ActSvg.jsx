/* eslint-disable */
/* tslint:disable */
// @ts-nocheck
/* prettier-ignore-start */
import React from "react";
import { classNames } from "@plasmicapp/react-web";

export function ActSvgIcon(props) {
  const { className, style, title, ...restProps } = props;
  return (
    <svg
      xmlns={"http://www.w3.org/2000/svg"}
      fill={"none"}
      viewBox={"0 0 19 18"}
      height={"1em"}
      className={classNames("plasmic-default__svg", className)}
      style={style}
      {...restProps}
    >
      {title && <title>{title}</title>}

      <path
        fill={"currentColor"}
        d={
          "M1.9 15.307V13.51h1.9V7.227q0-1.863 1.188-3.31Q6.174 2.47 8.075 2.02v-.628q0-.562.416-.954A1.42 1.42 0 0 1 9.5.045q.593 0 1.01.393.417.394.415.954v.628q1.9.45 3.087 1.897a5.07 5.07 0 0 1 1.188 3.31v6.284h1.9v1.796zM9.5 18q-.785 0-1.341-.527a1.7 1.7 0 0 1-.559-1.268h3.8q0 .74-.558 1.268A1.88 1.88 0 0 1 9.5 18M0 7.227q0-2.244 1.057-4.118A9.3 9.3 0 0 1 3.895 0l1.116 1.436a7.4 7.4 0 0 0-2.267 2.492A6.64 6.64 0 0 0 1.9 7.227zm17.1 0a6.6 6.6 0 0 0-.844-3.3 7.4 7.4 0 0 0-2.266-2.49L15.106 0a9.3 9.3 0 0 1 2.839 3.109Q19 4.983 19 7.227z"
        }
      ></path>
    </svg>
  );
}

export default ActSvgIcon;
/* prettier-ignore-end */
