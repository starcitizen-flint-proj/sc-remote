import { DEFAULT_VIEWS } from "../default";
import { ViewResolver } from "./resolver";

/** 产品入口 P1 只允许单选：当前层列表固定为静态内置默认包。 */
export const defaultViewResolver = new ViewResolver([
  { name: "builtin:default", views: DEFAULT_VIEWS },
]);
