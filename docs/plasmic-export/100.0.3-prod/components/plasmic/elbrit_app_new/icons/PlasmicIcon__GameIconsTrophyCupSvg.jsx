/* eslint-disable */
/* tslint:disable */
// @ts-nocheck
/* prettier-ignore-start */
import React from "react";
import { classNames } from "@plasmicapp/react-web";

export function GameIconsTrophyCupSvgIcon(props) {
  const { className, style, title, ...restProps } = props;
  return (
    <svg
      xmlns={"http://www.w3.org/2000/svg"}
      xmlnsXlink={"http://www.w3.org/1999/xlink"}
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
        d={
          "M3.46.743a.6.6 0 0 0-.164.019c-.72.185-1.166.725-1.27 1.358-.103.634.077 1.349.446 2.046.728 1.374 2.224 2.71 4.143 3.018a8 8 0 0 1-.572-.786C4.672 5.956 3.582 4.909 3.032 3.87c-.324-.611-.452-1.212-.38-1.647.07-.435.283-.715.802-.848l.003-.002c-.002-.005.004-.003 0 0l.006.007c.019.018.06.08.078.181.036.204-.015.548-.286.903l.502.385c.366-.479.48-.988.407-1.4a.93.93 0 0 0-.269-.53.67.67 0 0 0-.436-.176m11.08 0a.67.67 0 0 0-.435.175.93.93 0 0 0-.269.532c-.073.411.04.92.407 1.399l.502-.385c-.271-.355-.322-.699-.286-.903a.36.36 0 0 1 .084-.188c-.004-.003.002-.005 0 0l.003.002c.52.133.732.413.803.848s-.057 1.036-.38 1.647c-.55 1.04-1.641 2.086-3.012 2.528q-.276.43-.573.786c1.92-.308 3.416-1.644 4.144-3.018.37-.697.55-1.412.445-2.046-.103-.633-.549-1.173-1.27-1.358a.6.6 0 0 0-.162-.019m-9.708.272c.075 1.284.589 2.92 1.284 4.247.377.719.804 1.348 1.222 1.782s.818.65 1.1.65h1.125c.28 0 .68-.216 1.099-.65s.845-1.063 1.222-1.782c.695-1.327 1.209-2.963 1.284-4.247zm3.36 7.312v.563h1.617v-.563zm.226 1.195c-.086.913-.45 2.035-.86 2.672h2.883c-.41-.637-.773-1.759-.859-2.672zm-1.352 3.305v.492h3.868v-.492zm-1.125 1.125v3.305h6.118v-3.305zm.809.809h4.5v1.687h-4.5z"
        }
      ></path>

      <defs>
        <linearGradient
          id={"a"}
          x1={"9"}
          x2={"9"}
          y1={".743"}
          y2={"17.257"}
          gradientUnits={"userSpaceOnUse"}
        >
          <stop stopColor={"#FAA958"}></stop>

          <stop offset={"1"} stopColor={"#BD640C"}></stop>
        </linearGradient>
      </defs>
    </svg>
  );
}

export default GameIconsTrophyCupSvgIcon;
/* prettier-ignore-end */
