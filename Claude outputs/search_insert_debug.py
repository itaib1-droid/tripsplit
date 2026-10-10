# הרצה: python3 search_insert_debug.py
# הקוד שלך כמו שהוא, עם הדפסות דיבאג בתוך הלולאה.

class Solution(object):
    def searchInsert(self, nums, target):
        right = 0
        left = len(nums) - 1
        print("  start: left=%s right=%s" % (left, right))

        steps = 0
        while left <= right:
            steps += 1
            if steps > 20:  # הגנה מלולאה אינסופית
                print("  !!! more than 20 iterations - infinite loop?")
                return "LOOP"

            middle = (left - right) / 2
            print("  step %d: left=%s right=%s middle=%s" % (steps, left, right, middle))

            if left == right - 1:
                return right if (target > nums[left] or target < nums[right]) else left
            elif nums[middle] == target:
                return middle
            elif nums[middle] < target:
                right = middle
            else:
                left = middle

        print("  exited the while without return")


# (nums, target, expected)
tests = [
    ([1, 3, 5, 6], 5, 2),   # target exists
    ([1, 3, 5, 6], 2, 1),   # insert in the middle
    ([1, 3, 5, 6], 7, 4),   # insert at the end
    ([1, 3, 5, 6], 0, 0),   # insert at the start
    ([1], 0, 0),            # single element
    ([1], 1, 0),
    ([1], 2, 1),
]

for nums, target, expected in tests:
    print("nums=%s target=%s expected=%s" % (nums, target, expected))
    try:
        got = Solution().searchInsert(nums, target)
    except Exception as e:
        got = "ERROR: %s: %s" % (type(e).__name__, e)
    status = "OK" if got == expected else "FAIL"
    print("  -> got %s   [%s]\n" % (got, status))
