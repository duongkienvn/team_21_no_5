<?php
declare(strict_types=1);

function positive_integer(mixed $value, string $field): int
{
    if ((!is_int($value) && !is_string($value))
        || filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) === false) {
        throw new ApiException(422, 'Invalid input.', [$field => 'Must be a positive integer.']);
    }
    return (int) $value;
}

function pagination_params(array $query): array
{
    $page = positive_integer($query['page'] ?? 1, 'page');
    $perPage = positive_integer($query['per_page'] ?? 5, 'per_page');
    if ($perPage > 100 || $page > 1000000) {
        throw new ApiException(422, 'Pagination parameters exceed the allowed limits.', [
            'pagination' => 'page must not exceed 1000000; per_page must not exceed 100.',
        ]);
    }
    return ['page' => $page, 'per_page' => $perPage, 'offset' => ($page - 1) * $perPage];
}

function search_keyword(array $query): string
{
    $value = $query['q'] ?? '';
    if (!is_string($value) || !mb_check_encoding($value, 'UTF-8') || mb_strlen($value, 'UTF-8') > 100) {
        throw new ApiException(422, 'Invalid search keyword.', ['q' => 'Must be valid UTF-8 and not exceed 100 characters.']);
    }
    return trim($value);
}

function validate_announcement(array $input): array
{
    $errors = [];
    $values = [];
    $rules = ['title' => ['Title', 150], 'content' => ['Content', 5000]];

    foreach ($rules as $field => [$label, $maxLength]) {
        $value = $input[$field] ?? '';
        if (!is_string($value)) {
            $errors[$field] = $label . ' must be a string.';
            continue;
        }
        $value = trim($value);
        if ($value === '') {
            $errors[$field] = 'Please enter the ' . mb_strtolower($label, 'UTF-8') . '.';
        } elseif (mb_strlen($value, 'UTF-8') > $maxLength) {
            $errors[$field] = $label . ' must not exceed ' . $maxLength . ' characters.';
        }
        $values[$field] = $value;
    }

    if ($errors !== []) {
        throw new ApiException(422, 'Please check your input.', $errors);
    }
    return $values;
}
