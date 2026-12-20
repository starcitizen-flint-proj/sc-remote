"""浏览器契约与上游帧共用的整数边界。"""

MAX_STATE_VERSION = 2**53 - 1


def decimal64(value: object, *, signed: bool) -> str:
    """检查协议整数或 ASCII 十进制输入，返回无前导零的规范字符串。"""
    if isinstance(value, str):
        digits = value.removeprefix("-") if signed else value
        if not digits.isascii() or not digits.isdigit() or len(digits) > 20:
            raise ValueError("必须是十进制整数字符串")
        number = int(value)
    elif isinstance(value, int) and not isinstance(value, bool):
        number = value
    else:
        raise ValueError("必须是整数或十进制字符串")

    lower, upper = (-(2**63), 2**63) if signed else (0, 2**64)
    if not lower <= number < upper:
        raise ValueError("超出 int64 范围" if signed else "超出 uint64 范围")
    return str(number)
