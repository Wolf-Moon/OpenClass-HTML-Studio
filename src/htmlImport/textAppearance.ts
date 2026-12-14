export type TextStyle = {
  fontFamily?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  backgroundColor?: string;
  backgroundImage?: string;
  iconImage?: string;
  localImages?: Record<string,string>;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
};
export type TextAppearance = TextStyle & {
  fontSize?: number;
  svgText?: boolean;
  svg?: boolean;
  svgIcon?: boolean;
  imageSite?: boolean;
  panorama?: boolean;
  placeholder?: boolean;
};
