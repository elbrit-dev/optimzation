/* eslint-disable */
/* tslint:disable */
// @ts-nocheck
/* prettier-ignore-start */
import React from "react";
import { classNames } from "@plasmicapp/react-web";

export function ResSvgIcon(props) {
  const { className, style, title, ...restProps } = props;
  return (
    <svg
      xmlns={"http://www.w3.org/2000/svg"}
      fill={"none"}
      viewBox={"0 0 18 18"}
      height={"1em"}
      className={classNames("plasmic-default__svg", className)}
      style={style}
      {...restProps}
    >
      {title && <title>{title}</title>}

      <path
        fill={"currentColor"}
        fillRule={"evenodd"}
        d={
          "M15.188 2.46a.598.598 0 0 0-.19-.987.6.6 0 0 0-.658.139l-.44.439A8.401 8.401 0 1 0 8.4 16.8a6 6 0 0 1-.717-1.236 7.2 7.2 0 1 1 5.366-12.662l-.852.852A6 6 0 1 0 7.3 14.299a6 6 0 0 1-.098-1.25A4.803 4.803 0 0 1 8.399 3.6a4.78 4.78 0 0 1 2.944 1.008l-.858.857a3.6 3.6 0 0 0-4.632 5.48.6.6 0 1 0 .85-.848 2.4 2.4 0 0 1 2.916-3.765l-.909.909a1.2 1.2 0 1 0 .849.848l1.386-1.386 2.952-2.952a7.16 7.16 0 0 1 1.668 3.933c.44.19.856.432 1.235.716a8.37 8.37 0 0 0-2.052-5.5zM18 13.2a4.8 4.8 0 1 1-9.6 0 4.8 4.8 0 0 1 9.6 0m-1.975-1.625a.6.6 0 0 1 0 .849l-3 3a.6.6 0 0 1-.85 0l-1.2-1.2a.6.6 0 1 1 .85-.849l.775.777 2.575-2.577a.6.6 0 0 1 .85 0"
        }
        clipRule={"evenodd"}
      ></path>
    </svg>
  );
}

export default ResSvgIcon;
/* prettier-ignore-end */
