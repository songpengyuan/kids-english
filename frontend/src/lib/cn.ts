/**
 * cn —— className 合并工具（shadcn-vue 约定）
 *
 * clsx 负责条件拼接，tailwind-merge 负责「后出现的同类工具类覆盖先出现的」，
 * 避免 cva 变体与调用方传入的 class 冲突时两份样式同时生效。
 */
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
